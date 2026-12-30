# Etapa 1: Construcción de la aplicación React + Vite
FROM node:20-alpine AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
ARG VITE_API_URL=/api
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# Etapa 2: Servidor Web Nginx compatible con PORT dinámico de Render (default 80)
FROM nginx:alpine

# Copiar build de Vite al directorio estático de Nginx
COPY --from=build /app/dist /usr/share/nginx/html

# Usar plantilla oficial de Nginx para inyectar ${PORT} automáticamente al arrancar
COPY nginx.conf /etc/nginx/templates/default.conf.template

ENV PORT=80
ENV NGINX_ENVSUBST_FILTER=^PORT$
EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD sh -c 'wget -qO- "http://127.0.0.1:${PORT:-80}/" >/dev/null || exit 1'

CMD ["nginx", "-g", "daemon off;"]
