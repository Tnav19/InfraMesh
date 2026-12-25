FROM ghcr.io/opentofu/opentofu:1.9.1-minimal@sha256:6a5de3d74c38e801458b0c75d40aac71a58876af51890d2e78c336b7e60b3675 AS tofu
FROM python:3.13-slim AS runtime
COPY --from=tofu /usr/local/bin/tofu /usr/local/bin/tofu
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY providers/ ./providers/
COPY operations/ ./operations/
COPY sync.py ./
USER 65532
CMD ["python","-u","sync.py"]

FROM runtime AS tests
COPY tests/ ./

FROM runtime AS production
