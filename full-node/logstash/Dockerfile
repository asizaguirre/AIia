FROM docker.elastic.co/logstash/logstash:8.15.3

# Driver Postgres JDBC com permissões de leitura adequadas para usuário logstash
ADD --chmod=0644 https://jdbc.postgresql.org/download/postgresql-42.7.2.jar /usr/share/logstash/logstash-core/lib/jars/postgresql.jar
RUN ls -l /usr/share/logstash/logstash-core/lib/jars/postgresql.jar
