# syntax=docker/dockerfile:1

FROM node:20-bookworm-slim
WORKDIR /app

COPY package.json package-lock.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
RUN npm ci

COPY client ./client
COPY server ./server
RUN npm run build -w client

ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000
CMD ["npm", "start"]
