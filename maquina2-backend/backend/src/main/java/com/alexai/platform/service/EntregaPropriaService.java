package com.alexai.platform.service;

import com.alexai.platform.dto.CalculoEntregaResponse;
import com.alexai.platform.dto.ConfiguracaoEntregaRequest;
import com.alexai.platform.dto.ConfiguracaoEntregaResponse;
import com.alexai.platform.dto.CriarPedidoRequest;
import com.alexai.platform.dto.PedidoResponse;
import com.alexai.platform.dto.ResultadoEnvioPedido;
import com.alexai.platform.persistence.ConfiguracaoEntregaLojaEntity;
import com.alexai.platform.persistence.ConfiguracaoEntregaLojaRepository;
import com.alexai.platform.persistence.ItemPedidoEntity;
import com.alexai.platform.persistence.PedidoEntity;
import com.alexai.platform.persistence.PedidoRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class EntregaPropriaService {
    private static final BigDecimal MAX_MONEY = new BigDecimal("99999999.99");

    private final ConfiguracaoEntregaLojaRepository configuracoes;
    private final PedidoRepository pedidos;

    public EntregaPropriaService(@Autowired(required = false) ConfiguracaoEntregaLojaRepository configuracoes,
                                 @Autowired(required = false) PedidoRepository pedidos) {
        this.configuracoes = configuracoes;
        this.pedidos = pedidos;
    }

    @Transactional(readOnly = true)
    public ConfiguracaoEntregaResponse obterConfiguracao(String ownerEmail, UUID restauranteId) {
        return ConfiguracaoEntregaResponse.from(obterConfiguracaoDaLoja(ownerEmail, restauranteId));
    }

    @Transactional
    public ConfiguracaoEntregaResponse salvarConfiguracao(
            String ownerEmail, UUID restauranteId, ConfiguracaoEntregaRequest request) {
        String owner = normalizarEmail(ownerEmail);
        ConfiguracaoEntregaLojaEntity entity = configuracoes.findByRestauranteId(restauranteId)
                .map(existing -> {
                    if (!existing.getOwnerEmail().equalsIgnoreCase(owner)) {
                        throw new ResponseStatusException(HttpStatus.CONFLICT,
                                "Este restaurante já possui uma configuração de entrega.");
                    }
                    return existing;
                })
                .orElseGet(ConfiguracaoEntregaLojaEntity::new);

        entity.setRestauranteId(restauranteId);
        entity.setOwnerEmail(owner);
        if (request.ativo() != null) {
            entity.setAtivo(request.ativo());
        }
        entity.setRaioMaximoKm(request.raioMaximoKm());
        entity.setTaxaBase(request.taxaBase());
        entity.setValorPedidoMinimoFreteGratis(request.valorPedidoMinimoFreteGratis());
        try {
            return ConfiguracaoEntregaResponse.from(configuracoes.saveAndFlush(entity));
        } catch (DataIntegrityViolationException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Já existe uma configuração para este restaurante.", exception);
        }
    }

    @Transactional(readOnly = true)
    public CalculoEntregaResponse calcularTaxa(
            String ownerEmail, UUID restauranteId, BigDecimal valorPedido, BigDecimal distanciaKm) {
        ConfiguracaoEntregaLojaEntity config = obterConfiguracaoDaLoja(ownerEmail, restauranteId);
        validarLojaAtiva(config);
        if (distanciaKm.compareTo(config.getRaioMaximoKm()) > 0) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "Endereço está fora da área de cobertura.");
        }

        boolean freteGratis = config.getValorPedidoMinimoFreteGratis() != null
                && valorPedido.compareTo(config.getValorPedidoMinimoFreteGratis()) >= 0;
        BigDecimal taxa = freteGratis ? BigDecimal.ZERO.setScale(2) : config.getTaxaBase();
        return new CalculoEntregaResponse(restauranteId, distanciaKm, valorPedido, taxa, freteGratis);
    }

    @Transactional
    public ResultadoEnvioPedido enviarPedido(String ownerEmail, String idempotenciaKey, CriarPedidoRequest request) {
        String owner = normalizarEmail(ownerEmail);
        String key = idempotenciaKey.trim();
        var existente = pedidos.findByIdempotenciaKey(key);
        if (existente.isPresent()) {
            PedidoEntity pedido = existente.get();
            if (!pedido.getOwnerEmail().equalsIgnoreCase(owner) || !mesmoPedido(pedido, request)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "A chave de idempotência já foi usada para outro pedido.");
            }
            return new ResultadoEnvioPedido(PedidoResponse.from(pedido), false);
        }

        BigDecimal subtotal = BigDecimal.ZERO;
        for (var item : request.itens()) {
            subtotal = subtotal.add(item.precoUnitario().multiply(BigDecimal.valueOf(item.quantidade())));
        }
        if (subtotal.compareTo(MAX_MONEY) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "O subtotal excede o limite monetário aceito.");
        }

        CalculoEntregaResponse quote = calcularTaxa(owner, request.restauranteId(), subtotal, request.distanciaKm());
        BigDecimal total = subtotal.add(quote.taxaEntrega());
        if (total.compareTo(MAX_MONEY) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "O total do pedido excede o limite monetário aceito.");
        }

        PedidoEntity pedido = new PedidoEntity();
        pedido.setRestauranteId(request.restauranteId());
        pedido.setOwnerEmail(owner);
        pedido.setClienteId(request.clienteId());
        pedido.setIdExterno(limpar(request.idExterno()));
        pedido.setPlataforma(request.plataforma().trim());
        pedido.setStatus("RECEBIDO");
        pedido.setValorTotal(total);
        pedido.setTaxaEntrega(quote.taxaEntrega());
        pedido.setDistanciaKm(request.distanciaKm());
        pedido.setEnderecoEntrega(request.enderecoEntrega().trim());
        pedido.setIdempotenciaKey(key);

        for (var itemRequest : request.itens()) {
            ItemPedidoEntity item = new ItemPedidoEntity();
            item.setNome(itemRequest.nome().trim());
            item.setQuantidade(itemRequest.quantidade());
            item.setPrecoUnitario(itemRequest.precoUnitario());
            pedido.addItem(item);
        }

        try {
            return new ResultadoEnvioPedido(PedidoResponse.from(pedidos.saveAndFlush(pedido)), true);
        } catch (DataIntegrityViolationException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "A chave de idempotência já foi processada.", exception);
        }
    }

    @Transactional(readOnly = true)
    public List<PedidoResponse> listarPedidos(String ownerEmail) {
        return pedidos.findAllByOwnerEmailIgnoreCaseOrderByCriadoEmDesc(normalizarEmail(ownerEmail))
                .stream().map(PedidoResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public PedidoResponse obterPedido(String ownerEmail, UUID pedidoId) {
        PedidoEntity pedido = pedidos.findByIdAndOwnerEmailIgnoreCase(pedidoId, normalizarEmail(ownerEmail))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Pedido não encontrado."));
        return PedidoResponse.from(pedido);
    }

    private ConfiguracaoEntregaLojaEntity obterConfiguracaoDaLoja(String ownerEmail, UUID restauranteId) {
        return configuracoes.findByRestauranteIdAndOwnerEmailIgnoreCase(
                        restauranteId, normalizarEmail(ownerEmail))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Configuração de entrega não encontrada."));
    }

    private void validarLojaAtiva(ConfiguracaoEntregaLojaEntity config) {
        if (!config.isAtivo()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A entrega própria está desativada.");
        }
    }

    private boolean mesmoPedido(PedidoEntity atual, CriarPedidoRequest request) {
        if (!atual.getRestauranteId().equals(request.restauranteId())
                || !java.util.Objects.equals(atual.getClienteId(), request.clienteId())
                || !java.util.Objects.equals(atual.getIdExterno(), limpar(request.idExterno()))
                || !atual.getPlataforma().equals(request.plataforma().trim())
                || atual.getDistanciaKm().compareTo(request.distanciaKm()) != 0
                || !atual.getEnderecoEntrega().equals(request.enderecoEntrega().trim())
                || atual.getItens().size() != request.itens().size()) {
            return false;
        }
        for (int i = 0; i < request.itens().size(); i++) {
            var esperado = request.itens().get(i);
            var salvo = atual.getItens().get(i);
            if (!salvo.getNome().equals(esperado.nome().trim())
                    || salvo.getQuantidade() != esperado.quantidade()
                    || salvo.getPrecoUnitario().compareTo(esperado.precoUnitario()) != 0) {
                return false;
            }
        }
        return true;
    }

    private String normalizarEmail(String email) {
        if (email == null || email.isBlank()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Autentique-se.");
        }
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private String limpar(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
