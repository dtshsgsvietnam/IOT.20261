FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY sql ./sql
COPY src ./src

EXPOSE 3000

CMD ["sh", "-c", "node src/migrate.js && node src/seed.js && exec node src/server.js"]
