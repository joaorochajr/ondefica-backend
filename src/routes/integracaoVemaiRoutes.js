const express = require('express')
const apiKeyVemai = require('../../middlewares/apiKeyVemai')
const {
    receberEvento,
    atualizarEvento,
    removerEvento
} = require('../controllers/integracaoVemaiController')

const router = express.Router()

router.use(apiKeyVemai)

router.post('/eventos', receberEvento)
router.put('/eventos/:idExterno', atualizarEvento)
router.delete('/eventos/:idExterno', removerEvento)

module.exports = router
