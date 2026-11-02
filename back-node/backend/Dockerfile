
FROM eclipse-temurin:25-jdk AS build

WORKDIR /build

# Baixa as dependências ANTES de copiar o código: enquanto só o pom.xml mudar,
# o Maven não precisa baix ~1 GB de novo a cada rebuild (economia de ~10 min).
COPY pom.xml .
RUN apt-get update && apt-get install -y maven \
    && mvn -B -ntp -DskipTests dependency:go-offline || true

COPY src ./src
RUN mvn -B -ntp -DskipTests clean package

FROM eclipse-temurin:25-jre-jammy

WORKDIR /app

COPY --from=build /build/target/*.jar /app/app.jar

EXPOSE 8080

ENTRYPOINT ["java","-jar","/app/app.jar"]
