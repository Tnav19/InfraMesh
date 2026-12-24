FROM python:3.13-slim AS runtime
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY providers/ ./providers/
COPY sync.py ./
USER 65532
CMD ["python","-u","sync.py"]

FROM runtime AS tests
COPY tests/ ./

FROM runtime AS production
