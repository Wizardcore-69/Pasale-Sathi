FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev
ENV NODE_ENV=production DB_FILE=/data/khata.db
EXPOSE 3000
CMD ["node","server/index.js"]
