# Desafio Técnico BX2 — Monitoramento de Cercas Virtuais

Aplicação de monitoramento de cercas virtuais (geofencing) em tempo real desenvolvida com **Node.js (LTS v26.15.0)**, **NestJS Microservices**, **KafkaJS**, **Turf.js** e **Zod**.

O sistema consome telemetria de localização de veículos em um tópico Kafka, verifica se cada dispositivo está dentro ou fora do seu polígono designado (GeoJSON), mantém o estado anterior em memória, exibe logs no console para cada mensagem recebida (com destaque visual para transições) e faz *append* dos relatórios de permanência no arquivo `movimentacoes.csv`.

---

## Arquitetura

```mermaid
flowchart LR
    K["Tópico Kafka<br/>(new-location-received)"] --> TC["TelemetryController<br/>(timestamp via KafkaContext)"]
    TC --> TS["TelemetryService<br/>(validação Zod + log)"]
    TS --> GS["GeofenceService<br/>(Turf.js + estado em memória)"]
    GJ["config_areas.geojson"] --> GS
    GS -- "EventEmitter2<br/>(report.csv.append)" --> RCS["ReportCsvService<br/>(WriteStream em modo append)"]
    RCS --> CSV["movimentacoes.csv"]
```

### Módulos
- **`TelemetryModule`**: Consome mensagens do tópico `new-location-received`, extrai o timestamp do evento diretamente do `KafkaContext`, valida o payload em tempo de execução com **Zod**, registra log simples por mensagem válida e isola erros para que mensagens malformadas (*poison pills*) nunca interrompam o consumidor.
- **`GeofenceModule`**: Carrega e valida polígonos (`Polygon` e `MultiPolygon`) de um arquivo GeoJSON `FeatureCollection` na inicialização, realiza a verificação ponto-em-polígono com `@turf/boolean-point-in-polygon` (respeitando a ordem `[longitude, latitude]` do padrão GeoJSON), controla o estado em memória por `(device_id, zoneIdentifier)`, protege contra eventos fora de ordem e emite eventos de transição.
- **`ReportModule`**: Escuta o evento `report.csv.append` e grava linhas escapadas conforme RFC 4180 em `movimentacoes.csv` usando um `WriteStream` persistente em modo `append`, preservando o histórico entre reinicializações e encerrando o stream de forma segura no *graceful shutdown*.

---

## Pré-requisitos

- **Node.js** `>=26.15.0` (LTS)
- **pnpm** (via Corepack ou instalação direta)
- Certificados mTLS do Kafka (`ca.crt`, `user.crt`, `user.key`) e o arquivo `data/config_areas.geojson`

---

## Configuração

1. **Instale as dependências:**
   ```bash
   pnpm install
   ```

2. **Configure as variáveis de ambiente:**
   ```bash
   cp .env.example .env
   ```
   Preencha as credenciais e caminhos no arquivo `.env`:

   | Variável | Obrigatória | Descrição |
   | :--- | :---: | :--- |
   | `KAFKA_BROKER` | Sim | Endereço(s) do broker Kafka separados por vírgula (ex.: `integra.spocws.icu:443`) |
   | `KAFKA_CLIENT_ID` | Sim | Identificador do cliente Kafka |
   | `KAFKA_GROUP_ID` | Sim | ID do grupo de consumo (*consumer group*) |
   | `KAFKA_POSTFIX_ID` | Não | Sufixo opcional do cliente/consumidor no NestJS (padrão: `""`) |
   | `KAFKA_SSL_CA_PATH` | Sim | Caminho para o certificado CA (`ca.crt`) |
   | `KAFKA_SSL_CERT_PATH` | Sim | Caminho para o certificado do cliente (`user.crt`) |
   | `KAFKA_SSL_KEY_PATH` | Sim | Caminho para a chave privada do cliente (`user.key`) |
   | `KAFKA_SSL_KEY_PASSPHRASE` | Sim | Senha (*passphrase*) da chave privada |
   | `KAFKA_SSL_REJECT_UNAUTHORIZED` | Não | Validação estrita do certificado TLS (padrão: `true`; defina como `false` apenas para brokers com certificado autoassinado ou hostname divergente) |
   | `KAFKA_CONNECTION_TIMEOUT_MS` | Não | Timeout de conexão TCP/TLS com o broker em milissegundos (padrão: `10000`) |
   | `KAFKA_AUTH_TIMEOUT_MS` | Não | Timeout de autenticação com o broker em milissegundos (padrão: `10000`) |
   | `KAFKA_REQUEST_TIMEOUT_MS` | Não | Timeout de requisições ao broker em milissegundos (padrão: `30000`) |
   | `GEOFENCE_DATA_PATH` | Não | Caminho para o GeoJSON de áreas (padrão: `./data/config_areas.geojson`) |
   | `CSV_OUTPUT_PATH` | Não | Caminho do relatório CSV de saída (padrão: `./data/movimentacoes.csv`) |

3. **Prepare o arquivo GeoJSON de áreas:**
   Copie o arquivo de exemplo ou posicione o seu `config_areas.geojson` em `data/`:
   ```bash
   cp data/config_areas.example.geojson data/config_areas.geojson
   ```

---

## Executando a Aplicação

```bash
# Desenvolvimento (watch mode)
pnpm run start:dev

# Build e execução em produção
pnpm run build
pnpm run start:prod
```

### Executando com Docker / Podman

```bash
docker build -t bx2-geofence-monitor .

docker run --rm \
  --env-file .env \
  -v "$(pwd)/credentials:/app/credentials:ro" \
  -v "$(pwd)/data:/app/data" \
  bx2-geofence-monitor
```

---

## Testes e Qualidade de Código

```bash
# Testes unitários e de integração
pnpm run test

# Relatório de cobertura
pnpm run test:cov

# Lint com checagem de tipos (oxlint)
pnpm run lint

# Formatação (Prettier)
pnpm run format
```

---

## Estrutura do Relatório CSV (`movimentacoes.csv`)

Novas linhas são adicionadas (**append**) somente quando ocorre uma transição entre `INSIDE` e `OUTSIDE` na cerca virtual designada ao dispositivo:

```csv
timestamp,device_id,plate,zone_identifier,area_name,transition,duration_seconds,latitude,longitude
2026-12-10T10:02:00.000Z,101,SHP-0001,SHP-001,Shopping da Bahia,ENTER,120,-12.983,-38.46
2026-12-10T10:08:00.000Z,101,SHP-0001,SHP-001,Shopping da Bahia,EXIT,180,-12.95,-38.4
```

- **Primeiro evento do dispositivo/zona:** Inicializa o estado em memória sem gravar no CSV.
- **`ENTER` (`OUTSIDE -> INSIDE`):** `duration_seconds` representa o tempo que o dispositivo permaneceu **fora** antes de entrar.
- **`EXIT` (`INSIDE -> OUTSIDE`):** `duration_seconds` representa o tempo que o dispositivo permaneceu **dentro** antes de sair.
- **Estado inalterado:** Nenhuma linha é gravada no CSV e `lastTransitionAt` é preservado para o cálculo da próxima transição.
- **Persistência entre reinicializações:** O arquivo `movimentacoes.csv` existente é preservado em modo `append`; o cabeçalho CSV só é escrito quando o arquivo não existe ou está vazio.

---

## Principais Decisões Técnicas

- **Event Time em vez de Processing Time:** Utiliza o timestamp da mensagem Kafka (`KafkaContext`) em vez de `Date.now()` para garantir que os tempos de permanência permaneçam precisos mesmo durante o reprocessamento de *backlog*, com proteção contra mensagens fora de ordem.
- **Persistência Desacoplada:** `GeofenceService` emite o evento `report.csv.append` via `EventEmitter2` em vez de acoplar diretamente a lógica geoespacial à escrita em disco, facilitando a adição futura de outros destinos (banco de dados, webhooks, etc.).
- **Validação em Tempo de Execução:** O schema Zod em `TelemetryService` protege a aplicação contra payloads inválidos ou coordenadas fora dos limites geográficos (WGS84), evitando falhas no consumidor Kafka.
