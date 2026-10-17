package com.alexai.platform.service;

import com.alexai.platform.dto.PlataformaEntregaRequest;
import com.alexai.platform.dto.PlataformaEntregaResponse;
import com.alexai.platform.persistence.PlataformaEntregaEntity;
import com.alexai.platform.persistence.PlataformaEntregaRepository;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
public class PlataformaEntregaService {

    private final PlataformaEntregaRepository repository;

    public PlataformaEntregaService(PlataformaEntregaRepository repository) {
        this.repository = repository;
    }

    /**
     * Lista todas as plataformas de entrega cadastradas para um restaurante e owner.
     */
    public List<PlataformaEntregaResponse> listar(String ownerEmail, UUID restauranteId) {
        return repository
                .findAllByRestauranteIdAndOwnerEmailIgnoreCase(restauranteId, ownerEmail.trim())
                .stream()
                .map(PlataformaEntregaResponse::from)
                .toList();
    }

    /**
     * Cria ou atualiza uma plataforma de entrega para o restaurante.
     * Se já existir uma com o mesmo tipo, faz update; caso contrário, cria.
     */
    public PlataformaEntregaResponse salvar(String ownerEmail, UUID restauranteId, PlataformaEntregaRequest request) {
        String cleanEmail = ownerEmail.trim();
        String tipo = request.tipo() != null ? request.tipo().trim().toUpperCase() : "OUTRO";

        Optional<PlataformaEntregaEntity> existing =
                repository.findByRestauranteIdAndTipoAndOwnerEmailIgnoreCase(restauranteId, tipo, cleanEmail);

        PlataformaEntregaEntity entity = existing.orElseGet(PlataformaEntregaEntity::new);

        entity.setRestauranteId(restauranteId);
        entity.setOwnerEmail(cleanEmail);
        entity.setTipo(tipo);
        entity.setNome(request.nome() != null && !request.nome().isBlank() ? request.nome().trim() : tipo);
        entity.setAtivo(request.ativo() != null ? request.ativo() : true);
        entity.setComissaoPercentual(request.comissaoPercentual() != null ? request.comissaoPercentual() : BigDecimal.ZERO);
        entity.setTaxaFixa(request.taxaFixa() != null ? request.taxaFixa() : BigDecimal.ZERO);
        entity.setObservacoes(request.observacoes());

        return PlataformaEntregaResponse.from(repository.save(entity));
    }

    /**
     * Remove uma plataforma de entrega pelo ID, verificando ownership pelo email.
     */
    public void deletar(String ownerEmail, UUID id) {
        PlataformaEntregaEntity entity = repository
                .findByIdAndOwnerEmailIgnoreCase(id, ownerEmail.trim())
                .orElseThrow(() -> new IllegalArgumentException("Plataforma não encontrada ou sem permissão."));
        repository.delete(entity);
    }
}
