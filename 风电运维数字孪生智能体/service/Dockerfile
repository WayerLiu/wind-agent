FROM python:3.12-slim

WORKDIR /app
COPY service /app/service
COPY web /app/web

ENV PYTHONUNBUFFERED=1
EXPOSE 8090

CMD ["python", "-m", "service.twin_api"]
