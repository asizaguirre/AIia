FROM docker.elastic.co/logstash/logstash:8.15.3
# NOTA: a imagem base 8.15.3 JÁ traz os plugins usados pelo pipeline
#   - entrada  `jdbc`          -> logstash-integration-jdbc (logstash-input-jdbc)
#   - saída    `elasticsearch` -> logstash-output-elasticsearch
# (confirmado com: bin/logstash-plugin list | grep -E 'jdbc|elasticsearch')
#
# Por isso NÃO instalamos nada aqui: o antigo
#   RUN logstash-plugin install logstash-integration-jdbc logstash-integration-elasticsearch
# abortava o build com "ERROR: Installation aborted, verification failed for
# logstash-integration-elasticsearch" (verificação de assinatura do gem falha em
# algumas releases), e sem imagem do Logstash o `docker compose up -d` da M1
# inteira não subia (Postgres/ES/Kibana nem eram criados).
# Driver Postgres baixado no build (evita curl manual no host)
# ATENÇÃO: ADD de URL grava o arquivo com modo 0600/root, e o `RUN chmod` NÃO funciona
# (a imagem base já troca para o usuário 'logstash', sem privilégio -> "Operation not
# permitted"). O pipeline então abortava com:
#   "unable to load .../postgresql.jar from :jdbc_driver_library, file not readable"
# e o container entrava em crash-loop (nenhum índice criado no ES).
# A solução é forçar o modo já no ADD (BuildKit).
ADD --chmod=0644 https://jdbc.postgresql.org/download/postgresql-42.7.2.jar /usr/share/logstash/logstash-core/lib/jars/postgresql.jar
RUN ls -l /usr/share/logstash/logstash-core/lib/jars/postgresql.jar
