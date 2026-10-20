package com.alexai.platform.controller;

import com.alexai.platform.dto.CalculoEntregaRequest;
import com.alexai.platform.dto.CalculoEntregaResponse;
import com.alexai.platform.dto.ConfiguracaoEntregaRequest;
import com.alexai.platform.dto.ConfiguracaoEntregaResponse;
import com.alexai.platform.dto.CriarPedidoRequest;
import com.alexai.platform.dto.PedidoResponse;
import com.alexai.platform.persistence.ConfiguracaoEntregaLojaRepository;
import com.alexai.platform.persistence.PedidoRepository;
import com.alexai.platform.service.AdminAuthService;
import com.alexai.platform.service.EntregaPropriaService;
import com.alexai.platform.service.UserAccessService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/delivery")
@Validated
public class EntregaPropriaController {
    private final EntregaPropriaService entrega;
    private final ConfiguracaoEntregaLojaRepository configuracoes;
    private final PedidoRepository pedidos;
    private final AdminAuthService admins;
    private final UserAccessService users;

    public EntregaPropriaController(EntregaPropriaService entrega,
                                    @Autowired(required = false) ConfiguracaoEntregaLojaRepository configuracoes,
                                    @Autowired(required = false) PedidoRepository pedidos,
                                    AdminAuthService admins,
                                    UserAccessService users) {
        this.entrega = entrega;
        this.configuracoes = configuracoes;
        this.pedidos = pedidos;
        this.admins = admins;
        this.users = users;
    }

    @PutMapping("/restaurants/{restaurantId}/configuration")
    public ResponseEntity<?> salvarConfiguracao(@RequestParam String email,
                                                 @PathVariable UUID restaurantId,
                                                 @Valid @RequestBody ConfiguracaoEntregaRequest request) {
        ResponseEntity<?> unavailable = verificarDisponibilidade();
        if (unavailable != null) return unavailable;
        if (!autorizado(email)) return naoAutorizado();
        ConfiguracaoEntregaResponse response = entrega.salvarConfiguracao(email, restaurantId, request);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/restaurants/{restaurantId}/configuration")
    public ResponseEntity<?> obterConfiguracao(@RequestParam String email, @PathVariable UUID restaurantId) {
        ResponseEntity<?> unavailable = verificarDisponibilidade();
        if (unavailable != null) return unavailable;
        if (!autorizado(email)) return naoAutorizado();
        return ResponseEntity.ok(entrega.obterConfiguracao(email, restaurantId));
    }

    @PostMapping("/quotes")
    public ResponseEntity<?> calcularTaxa(@RequestParam String email,
                                          @Valid @RequestBody CalculoEntregaRequest request) {
        ResponseEntity<?> unavailable = verificarDisponibilidade();
        if (unavailable != null) return unavailable;
        if (!autorizado(email)) return naoAutorizado();
        CalculoEntregaResponse response = entrega.calcularTaxa(
                email, request.restauranteId(), request.valorPedido(), request.distanciaKm());
        return ResponseEntity.ok(response);
    }

    @PostMapping("/orders")
    public ResponseEntity<?> enviarPedido(@RequestParam String email,
                                          @RequestHeader("Idempotency-Key") @NotBlank @Size(max = 255) String idempotenciaKey,
                                          @Valid @RequestBody CriarPedidoRequest request) {
        ResponseEntity<?> unavailable = verificarDisponibilidade();
        if (unavailable != null) return unavailable;
        if (!autorizado(email)) return naoAutorizado();
        var result = entrega.enviarPedido(email, idempotenciaKey, request);
        return ResponseEntity.status(result.criado() ? HttpStatus.CREATED : HttpStatus.OK).body(result.pedido());
    }

    @GetMapping("/orders")
    public ResponseEntity<?> listarPedidos(@RequestParam String email) {
        ResponseEntity<?> unavailable = verificarDisponibilidade();
        if (unavailable != null) return unavailable;
        if (!autorizado(email)) return naoAutorizado();
        List<PedidoResponse> response = entrega.listarPedidos(email);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/orders/{orderId}")
    public ResponseEntity<?> obterPedido(@RequestParam String email, @PathVariable UUID orderId) {
        ResponseEntity<?> unavailable = verificarDisponibilidade();
        if (unavailable != null) return unavailable;
        if (!autorizado(email)) return naoAutorizado();
        return ResponseEntity.ok(entrega.obterPedido(email, orderId));
    }

    private ResponseEntity<?> verificarDisponibilidade() {
        if (configuracoes == null || pedidos == null) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(Map.of("message", "Entrega própria exige Postgres (PERSISTENCE_MODE=postgres + data-node ativo)."));
        }
        return null;
    }

    private boolean autorizado(String email) {
        return admins.isAdmin(email) || users.isAllowed(email);
    }

    private ResponseEntity<?> naoAutorizado() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Autentique-se."));
    }
}
