package com.alexai.platform.controller;

import com.alexai.platform.dto.PlataformaEntregaRequest;
import com.alexai.platform.dto.PlataformaEntregaResponse;
import com.alexai.platform.persistence.PlataformaEntregaRepository;
import com.alexai.platform.service.AdminAuthService;
import com.alexai.platform.service.PlataformaEntregaService;
import com.alexai.platform.service.UserAccessService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/delivery/platforms")
public class PlataformaEntregaController {

    private final PlataformaEntregaService service;
    private final PlataformaEntregaRepository plataformaRepo;
    private final AdminAuthService admins;
    private final UserAccessService users;

    public PlataformaEntregaController(
            @Autowired(required = false) PlataformaEntregaService service,
            @Autowired(required = false) PlataformaEntregaRepository plataformaRepo,
            AdminAuthService admins,
            UserAccessService users) {
        this.service = service;
        this.plataformaRepo = plataformaRepo;
        this.admins = admins;
        this.users = users;
    }

    @GetMapping
    public ResponseEntity<?> listar(@RequestParam String email,
                                    @RequestParam UUID restauranteId) {
        if (plataformaRepo == null || service == null) return serviceUnavailable();
        if (!autorizado(email)) return naoAutorizado();
        List<PlataformaEntregaResponse> result = service.listar(email, restauranteId);
        return ResponseEntity.ok(result);
    }

    @PostMapping
    public ResponseEntity<?> salvar(@RequestParam String email,
                                    @RequestParam UUID restauranteId,
                                    @RequestBody PlataformaEntregaRequest request) {
        if (plataformaRepo == null || service == null) return serviceUnavailable();
        if (!autorizado(email)) return naoAutorizado();
        PlataformaEntregaResponse response = service.salvar(email, restauranteId, request);
        return ResponseEntity.ok(response);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deletar(@PathVariable UUID id,
                                     @RequestParam String email) {
        if (plataformaRepo == null || service == null) return serviceUnavailable();
        if (!autorizado(email)) return naoAutorizado();
        try {
            service.deletar(email, id);
            return ResponseEntity.noContent().build();
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", e.getMessage()));
        }
    }

    private boolean autorizado(String email) {
        return admins.isAdmin(email) || users.isAllowed(email);
    }

    private ResponseEntity<?> naoAutorizado() {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of("message", "Autentique-se."));
    }

    private ResponseEntity<?> serviceUnavailable() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("message", "Plataformas de entrega exigem Postgres (PERSISTENCE_MODE=postgres)."));
    }
}
