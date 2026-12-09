const crypto = require('crypto')

// Compara em tempo constante (hash dos dois lados garante o mesmo tamanho)
function chavesIguais(recebida, esperada) {
    const a = crypto.createHash('sha256').update(String(recebida)).digest()
    const b = crypto.createHash('sha256').update(String(esperada)).digest()
    return crypto.timingSafeEqual(a, b)
}

// Autentica chamadas servidor-a-servidor vindas do VemAi.
// O VemAi envia a chave no header:  x-api-key: <VEMAI_API_KEY>
// (também aceita  Authorization: Bearer <chave>)
function apiKeyVemai(req, res, next) {
    const esperada = process.env.VEMAI_API_KEY

    // Sem chave configurada a integração fica desligada (nunca aberta)
    if (!esperada) {
        return res.status(503).json({ message: 'Integração com o VemAi não configurada' })
    }

    const bearer = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i)
    const recebida = req.headers['x-api-key'] || (bearer && bearer[1])

    if (!recebida || !chavesIguais(recebida, esperada)) {
        return res.status(401).json({ message: 'Chave de API inválida' })
    }

    next()
}

module.exports = apiKeyVemai
