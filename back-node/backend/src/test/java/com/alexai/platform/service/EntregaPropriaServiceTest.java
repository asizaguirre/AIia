package com.alexai.platform.service;

import com.alexai.platform.dto.ConfiguracaoEntregaRequest;
import com.alexai.platform.dto.CriarPedidoRequest;
import com.alexai.platform.dto.ItemPedidoRequest;
import com.alexai.platform.persistence.ConfiguracaoEntregaLojaEntity;
import com.alexai.platform.persistence.ConfiguracaoEntregaLojaRepository;
import com.alexai.platform.persistence.PedidoEntity;
import com.alexai.platform.persistence.PedidoRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@SuppressWarnings("null")
class EntregaPropriaServiceTest {
    private static final String OWNER = "loja@example.com";
    private static final UUID RESTAURANT_ID = UUID.randomUUID();

    private ConfiguracaoEntregaLojaRepository configuracoes;
    private PedidoRepository pedidos;
    private EntregaPropriaService service;
    private ConfiguracaoEntregaLojaEntity config;

    @BeforeEach
    void setUp() {
        configuracoes = mock(ConfiguracaoEntregaLojaRepository.class);
        pedidos = mock(PedidoRepository.class);
        service = new EntregaPropriaService(configuracoes, pedidos);

        config = new ConfiguracaoEntregaLojaEntity();
        config.setRestauranteId(RESTAURANT_ID);
        config.setOwnerEmail(OWNER);
        config.setAtivo(true);
        config.setRaioMaximoKm(new BigDecimal("5.00"));
        config.setTaxaBase(new BigDecimal("15.00"));
        config.setValorPedidoMinimoFreteGratis(new BigDecimal("100.00"));
        when(configuracoes.findByRestauranteIdAndOwnerEmailIgnoreCase(RESTAURANT_ID, OWNER))
                .thenReturn(Optional.of(config));
    }

    @Test
    void calculaTaxaBaseAbaixoDoLimiteDeFreteGratis() {
        var quote = service.calcularTaxa(OWNER, RESTAURANT_ID,
                new BigDecimal("99.99"), new BigDecimal("2.50"));

        assertEquals(new BigDecimal("15.00"), quote.taxaEntrega());
        assertFalse(quote.freteGratis());
    }

    @Test
    void aplicaFreteGratisNoLimiteConfigurado() {
        var quote = service.calcularTaxa(OWNER, RESTAURANT_ID,
                new BigDecimal("100.00"), new BigDecimal("5.00"));

        assertEquals(0, quote.taxaEntrega().compareTo(BigDecimal.ZERO));
        assertTrue(quote.freteGratis());
    }

    @Test
    void rejeitaEnderecoForaDaCoberturaMesmoQuandoPedidoQualificaParaFreteGratis() {
        var error = assertThrows(ResponseStatusException.class, () ->
                service.calcularTaxa(OWNER, RESTAURANT_ID,
                        new BigDecimal("500.00"), new BigDecimal("5.01")));

        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, error.getStatusCode());
    }

    @Test
    void rejeitaConfiguracaoDeOutraLoja() {
        when(configuracoes.findByRestauranteIdAndOwnerEmailIgnoreCase(RESTAURANT_ID, OWNER))
                .thenReturn(Optional.empty());

        var error = assertThrows(ResponseStatusException.class, () ->
                service.calcularTaxa(OWNER, RESTAURANT_ID,
                        new BigDecimal("20.00"), new BigDecimal("1.00")));

        assertEquals(HttpStatus.NOT_FOUND, error.getStatusCode());
    }

    @Test
    void rejeitaEntregaDesativada() {
        config.setAtivo(false);

        var error = assertThrows(ResponseStatusException.class, () ->
                service.calcularTaxa(OWNER, RESTAURANT_ID,
                        new BigDecimal("20.00"), new BigDecimal("1.00")));

        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
    }

    @Test
    void cobraTaxaBaseQuandoFreteGratisNaoEstaConfigurado() {
        config.setValorPedidoMinimoFreteGratis(null);

        var quote = service.calcularTaxa(OWNER, RESTAURANT_ID,
                new BigDecimal("500.00"), new BigDecimal("2.00"));

        assertEquals(new BigDecimal("15.00"), quote.taxaEntrega());
        assertFalse(quote.freteGratis());
    }

    @Test
    void criaPedidoComSubtotalItensTaxaEIdempotencia() {
        when(pedidos.findByIdempotenciaKey("order-123")).thenReturn(Optional.empty());
        when(pedidos.saveAndFlush(any(PedidoEntity.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        var result = service.enviarPedido(OWNER, "order-123", request());

        var response = result.pedido();
        assertTrue(result.criado());
        assertEquals(new BigDecimal("45.00"), response.valorTotal());
        assertEquals(new BigDecimal("15.00"), response.taxaEntrega());
        assertEquals("RECEBIDO", response.status());
        assertEquals(1, response.itens().size());
        assertEquals("Pizza", response.itens().getFirst().nome());
        verify(pedidos).saveAndFlush(any(PedidoEntity.class));
    }

    @Test
    void repeticaoDaMesmaChaveRetornaPedidoExistenteSemRegravar() {
        PedidoEntity existing = pedidoExistente();
        when(pedidos.findByIdempotenciaKey("order-123")).thenReturn(Optional.of(existing));

        var result = service.enviarPedido(OWNER, "order-123", request());

        var response = result.pedido();
        assertFalse(result.criado());
        assertEquals(new BigDecimal("45.00"), response.valorTotal());
        assertEquals(1, response.itens().size());
        verify(pedidos, never()).saveAndFlush(any(PedidoEntity.class));
        verify(configuracoes, never()).findByRestauranteIdAndOwnerEmailIgnoreCase(any(), any());
    }

    @Test
    void impedeReusoDeChaveParaOutroPedido() {
        when(pedidos.findByIdempotenciaKey("order-123")).thenReturn(Optional.of(pedidoExistente()));
        CriarPedidoRequest different = new CriarPedidoRequest(RESTAURANT_ID, null, "SITE", null,
                "Rua A, 100", new BigDecimal("2.50"),
                List.of(new ItemPedidoRequest("Pizza", 2, new BigDecimal("30.00"))));

        var error = assertThrows(ResponseStatusException.class, () ->
                service.enviarPedido(OWNER, "order-123", different));

        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        verify(pedidos, never()).saveAndFlush(any(PedidoEntity.class));
    }

    @Test
    void chaveDeIdempotenciaTambemConfereDistanciaDoPedido() {
        when(pedidos.findByIdempotenciaKey("order-123")).thenReturn(Optional.of(pedidoExistente()));
        CriarPedidoRequest differentDistance = new CriarPedidoRequest(RESTAURANT_ID, null, "SITE", null,
                "Rua A, 100", new BigDecimal("4.00"),
                List.of(new ItemPedidoRequest("Pizza", 1, new BigDecimal("30.00"))));

        var error = assertThrows(ResponseStatusException.class, () ->
                service.enviarPedido(OWNER, "order-123", differentDistance));

        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
    }

    @Test
    void impedeReusoDeChaveDeOutroProprietario() {
        PedidoEntity existing = pedidoExistente();
        existing.setOwnerEmail("outra-loja@example.com");
        when(pedidos.findByIdempotenciaKey("order-123")).thenReturn(Optional.of(existing));

        var error = assertThrows(ResponseStatusException.class, () ->
                service.enviarPedido(OWNER, "order-123", request()));

        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        verify(pedidos, never()).saveAndFlush(any(PedidoEntity.class));
    }

    @Test
    void rejeitaSubtotalMaiorQuePrecisaoDoBanco() {
        CriarPedidoRequest expensive = new CriarPedidoRequest(RESTAURANT_ID, null, "SITE", null,
                "Rua A, 100", BigDecimal.ONE,
                List.of(new ItemPedidoRequest("Produto", Integer.MAX_VALUE, new BigDecimal("99999999.99"))));
        when(pedidos.findByIdempotenciaKey("order-large")).thenReturn(Optional.empty());

        var error = assertThrows(ResponseStatusException.class, () ->
                service.enviarPedido(OWNER, "order-large", expensive));

        assertEquals(HttpStatus.BAD_REQUEST, error.getStatusCode());
        verify(configuracoes, never()).findByRestauranteIdAndOwnerEmailIgnoreCase(any(), any());
    }

    @Test
    void salvaConfiguracaoVinculadaAoProprietario() {
        when(configuracoes.findByRestauranteId(RESTAURANT_ID)).thenReturn(Optional.empty());
        when(configuracoes.saveAndFlush(any(ConfiguracaoEntregaLojaEntity.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        var response = service.salvarConfiguracao(OWNER, RESTAURANT_ID,
                new ConfiguracaoEntregaRequest(true, new BigDecimal("4.00"),
                        new BigDecimal("12.00"), null));

        assertEquals(RESTAURANT_ID, response.restauranteId());
        assertTrue(response.ativo());
        verify(configuracoes).saveAndFlush(any(ConfiguracaoEntregaLojaEntity.class));
    }

    @Test
    void impedeAlteracaoDaConfiguracaoDeOutroProprietario() {
        config.setOwnerEmail("outra-loja@example.com");
        when(configuracoes.findByRestauranteId(RESTAURANT_ID)).thenReturn(Optional.of(config));

        var error = assertThrows(ResponseStatusException.class, () ->
                service.salvarConfiguracao(OWNER, RESTAURANT_ID,
                        new ConfiguracaoEntregaRequest(true, new BigDecimal("4.00"),
                                new BigDecimal("12.00"), null)));

        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        verify(configuracoes, never()).saveAndFlush(any(ConfiguracaoEntregaLojaEntity.class));
    }

    private CriarPedidoRequest request() {
        return new CriarPedidoRequest(RESTAURANT_ID, null, "SITE", null,
                "Rua A, 100", new BigDecimal("2.50"),
                List.of(new ItemPedidoRequest("Pizza", 1, new BigDecimal("30.00"))));
    }

    private PedidoEntity pedidoExistente() {
        PedidoEntity pedido = new PedidoEntity();
        pedido.setRestauranteId(RESTAURANT_ID);
        pedido.setOwnerEmail(OWNER);
        pedido.setPlataforma("SITE");
        pedido.setStatus("RECEBIDO");
        pedido.setValorTotal(new BigDecimal("45.00"));
        pedido.setTaxaEntrega(new BigDecimal("15.00"));
        pedido.setDistanciaKm(new BigDecimal("2.50"));
        pedido.setEnderecoEntrega("Rua A, 100");
        pedido.setIdempotenciaKey("order-123");
        var item = new com.alexai.platform.persistence.ItemPedidoEntity();
        item.setNome("Pizza");
        item.setQuantidade(1);
        item.setPrecoUnitario(new BigDecimal("30.00"));
        pedido.addItem(item);
        return pedido;
    }
}
