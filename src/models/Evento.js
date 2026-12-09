const mongoose = require('mongoose')

const EventoSchema = new mongoose.Schema({
    descricao: {
        type: String,
        required: true,
        trim: true
    },
    nome_local: {
        type: String,
        trim: true,
        default: ''
    },
    nome_endereco: {
        type: String,
        trim: true,
        default: ''
    },
    data_inicio: {
        type: Date,
        required: true
    },
    data_fim: {
        type: Date,
        required: true
    },
    latitude: {
        type: Number,
        required: true,
        min: -90,
        max: 90
    },
    longitude: {
        type: Number,
        required: true,
        min: -180,
        max: 180
    },
    administradores: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Usuario'
    }],
    // De onde o evento veio: criado no próprio OndeFica ou enviado pelo VemAi
    origem: {
        type: String,
        enum: ['ondefica', 'vemai'],
        default: 'ondefica'
    },
    // Id do evento no sistema de origem (garante que o mesmo evento não duplica)
    id_externo: {
        type: String,
        trim: true
    }
}, {
    timestamps: true
})

// Um evento externo só pode existir uma vez por origem
EventoSchema.index(
    { origem: 1, id_externo: 1 },
    { unique: true, partialFilterExpression: { id_externo: { $type: 'string' } } }
)

module.exports = mongoose.model('Evento', EventoSchema)
