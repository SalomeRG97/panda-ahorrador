FROM node:20-alpine

WORKDIR /app

# Copiar manifiesto de dependencias
COPY package*.json ./

# Instalar dependencias de producción
RUN npm ci --omit=dev --legacy-peer-deps

# Copiar código de la aplicación
COPY . .

# Crear carpetas de subidas y logs con permisos para 'node'
RUN mkdir -p uploads/avatars logs && chown -R node:node /app

USER node

# Exponer el puerto 3000 por defecto
EXPOSE 3000

ENV NODE_ENV=production

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health', (r) => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["node", "src/server.js"]
