FROM node:24-slim AS compile
WORKDIR /srv
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-slim
WORKDIR /srv
ENV NODE_ENV=production
COPY --from=compile /srv/build build/
COPY --from=compile /srv/node_modules node_modules/
COPY package.json ./
USER node
CMD ["npm", "start"]
