const axios = require('axios')
const Evento = require('../models/Evento')
const Stand = require('../models/Stand')

const ORIGEM = 'vemai'
const NOME_STAND_CENTRO = 'Centro do evento' // mesmo nome criado pelo front ao cadastrar um evento

// Fallback: se o VemAi não mandar coordenadas, tenta geocodificar o endereço
// (mesmo serviço que o front do OndeFica já usa).
async function geocodificar(endereco) {
    try {
        const { data } = await axios.get('https://nominatim.openstreetmap.org/search', {
            params: { format: 'json', q: endereco, limit: 1 },
            headers: { 'User-Agent': 'OndeFica-Integracao-VemAi/1.0' },
            timeout: 5000
        })
        if (!Array.isArray(data) || data.length === 0) return null
        return { latitude: Number(data[0].lat), longitude: Number(data[0].lon) }
    } catch (error) {
        console.error('Falha ao geocodificar endereço:', error.message)
        return null
    }
}

function texto(valor) {
    return typeof valor === 'string' ? valor.trim() : ''
}

// Valida o corpo vindo do VemAi e devolve os campos já no formato do Evento do OndeFica.
// Retorna { erro } ou { dados }.
async function montarDados(body) {
    const nome = texto(body.nome) || texto(body.descricao)
    if (!nome) return { erro: 'Campo "nome" é obrigatório' }
    if (nome.length > 300) return { erro: 'Campo "nome" excede 300 caracteres' }

    const data_inicio = new Date(body.data_inicio)
    const data_fim = new Date(body.data_fim)
    if (!body.data_inicio || isNaN(data_inicio.getTime())) {
        return { erro: 'Campo "data_inicio" ausente ou inválido (use ISO 8601)' }
    }
    if (!body.data_fim || isNaN(data_fim.getTime())) {
        return { erro: 'Campo "data_fim" ausente ou inválido (use ISO 8601)' }
    }
    if (data_fim < data_inicio) {
        return { erro: '"data_fim" não pode ser anterior a "data_inicio"' }
    }

    const nome_local = texto(body.local) || texto(body.nome_local)
    const nome_endereco = texto(body.endereco) || texto(body.nome_endereco)

    let latitude = body.latitude === undefined || body.latitude === null || body.latitude === '' ? NaN : Number(body.latitude)
    let longitude = body.longitude === undefined || body.longitude === null || body.longitude === '' ? NaN : Number(body.longitude)

    if (isNaN(latitude) || isNaN(longitude)) {
        const consulta = [nome_endereco, nome_local].filter(Boolean).join(', ')
        const coords = consulta ? await geocodificar(consulta) : null
        if (!coords) {
            return { erro: 'Informe "latitude" e "longitude" (ou um "endereco" localizável)', status: 422 }
        }
        latitude = coords.latitude
        longitude = coords.longitude
    }

    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
        return { erro: 'Coordenadas fora do intervalo válido' }
    }

    return {
        dados: { descricao: nome, nome_local, nome_endereco, data_inicio, data_fim, latitude, longitude }
    }
}

function idExterno(valor) {
    if (typeof valor === 'number' && Number.isFinite(valor)) return String(valor)
    if (typeof valor === 'string' && valor.trim()) return valor.trim()
    return null
}

// Cria ou atualiza o evento (idempotente pelo id do VemAi)
async function salvar(idDoVemai, body, res) {
    const id_externo = idExterno(idDoVemai)
    if (!id_externo) return res.status(400).json({ message: 'Campo "id" do evento é obrigatório' })

    const { erro, dados, status } = await montarDados(body || {})
    if (erro) return res.status(status || 400).json({ message: erro })

    const filtro = { origem: ORIGEM, id_externo }
    const opcoes = {
        upsert: true,
        new: true,
        runValidators: true,
        setDefaultsOnInsert: true,
        includeResultMetadata: true
    }

    let resultado
    try {
        resultado = await Evento.findOneAndUpdate(filtro, { $set: dados }, opcoes)
    } catch (error) {
        // Duas requisições simultâneas com o mesmo id: a segunda cai no update
        if (error.code !== 11000) throw error
        resultado = await Evento.findOneAndUpdate(filtro, { $set: dados }, opcoes)
    }

    const evento = resultado.value
    const criado = !resultado.lastErrorObject?.updatedExisting

    if (criado) {
        // Ponto central do evento no mapa, igual ao que o OndeFica cria no cadastro manual
        await Stand.create({
            nome: NOME_STAND_CENTRO,
            descricao: '',
            data_inicio: dados.data_inicio,
            data_fim: dados.data_fim,
            latitude: dados.latitude,
            longitude: dados.longitude,
            cor_icone: 'blue',
            eventoId: evento._id
        })
    } else {
        // Mantém o ponto central em sincronia com o evento
        await Stand.updateMany(
            { eventoId: evento._id, nome: NOME_STAND_CENTRO },
            { $set: { data_inicio: dados.data_inicio, data_fim: dados.data_fim, latitude: dados.latitude, longitude: dados.longitude } }
        )
    }

    return res.status(criado ? 201 : 200).json({
        message: criado ? 'Evento criado no OndeFica' : 'Evento atualizado no OndeFica',
        id: evento._id,
        id_externo,
        criado
    })
}

// POST /integracoes/vemai/eventos
async function receberEvento(req, res) {
    try {
        return await salvar(req.body?.id, req.body, res)
    } catch (error) {
        console.error(error)
        return res.status(500).json({ message: 'Erro ao salvar evento do VemAi' })
    }
}

// PUT /integracoes/vemai/eventos/:idExterno
async function atualizarEvento(req, res) {
    try {
        return await salvar(req.params.idExterno, req.body, res)
    } catch (error) {
        console.error(error)
        return res.status(500).json({ message: 'Erro ao atualizar evento do VemAi' })
    }
}

// DELETE /integracoes/vemai/eventos/:idExterno
async function removerEvento(req, res) {
    try {
        const id_externo = idExterno(req.params.idExterno)
        const evento = await Evento.findOneAndDelete({ origem: ORIGEM, id_externo })
        if (!evento) return res.status(404).json({ message: 'Evento não encontrado' })

        await Stand.deleteMany({ eventoId: evento._id })
        return res.json({ message: 'Evento removido do OndeFica' })
    } catch (error) {
        console.error(error)
        return res.status(500).json({ message: 'Erro ao remover evento do VemAi' })
    }
}

module.exports = { receberEvento, atualizarEvento, removerEvento }
