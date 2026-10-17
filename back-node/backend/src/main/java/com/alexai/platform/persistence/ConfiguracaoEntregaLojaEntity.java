package com.alexai.platform.persistence;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "configuracao_entrega_loja")
public class ConfiguracaoEntregaLojaEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "restaurante_id", nullable = false, unique = true)
    private UUID restauranteId;

    @Column(name = "owner_email", nullable = false, columnDefinition = "citext")
    private String ownerEmail;

    @Column(nullable = false)
    private boolean ativo = true;

    @Column(name = "raio_maximo_km", nullable = false, precision = 5, scale = 2)
    private BigDecimal raioMaximoKm;

    @Column(name = "taxa_base", nullable = false, precision = 10, scale = 2)
    private BigDecimal taxaBase;

    @Column(name = "valor_pedido_minimo_frete_gratis", precision = 10, scale = 2)
    private BigDecimal valorPedidoMinimoFreteGratis;

    @CreationTimestamp
    @Column(name = "criado_em", nullable = false, updatable = false)
    private Instant criadoEm;

    @UpdateTimestamp
    @Column(name = "atualizado_em", nullable = false)
    private Instant atualizadoEm;

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getRestauranteId() { return restauranteId; }
    public void setRestauranteId(UUID restauranteId) { this.restauranteId = restauranteId; }
    public String getOwnerEmail() { return ownerEmail; }
    public void setOwnerEmail(String ownerEmail) { this.ownerEmail = ownerEmail; }
    public boolean isAtivo() { return ativo; }
    public void setAtivo(boolean ativo) { this.ativo = ativo; }
    public BigDecimal getRaioMaximoKm() { return raioMaximoKm; }
    public void setRaioMaximoKm(BigDecimal raioMaximoKm) { this.raioMaximoKm = raioMaximoKm; }
    public BigDecimal getTaxaBase() { return taxaBase; }
    public void setTaxaBase(BigDecimal taxaBase) { this.taxaBase = taxaBase; }
    public BigDecimal getValorPedidoMinimoFreteGratis() { return valorPedidoMinimoFreteGratis; }
    public void setValorPedidoMinimoFreteGratis(BigDecimal valorPedidoMinimoFreteGratis) {
        this.valorPedidoMinimoFreteGratis = valorPedidoMinimoFreteGratis;
    }
    public Instant getCriadoEm() { return criadoEm; }
    public Instant getAtualizadoEm() { return atualizadoEm; }
}
