# build stage (node >=22.12 required by vite 8)
FROM node:22-alpine AS builder

WORKDIR /app

ARG VITE_API_BASE_URL=http://localhost:8080/api/v1
ARG VITE_AI_MAX_INPUT_CHARS=500
ARG VITE_AI_MAX_HISTORY_MESSAGES=6
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_AI_MAX_INPUT_CHARS=${VITE_AI_MAX_INPUT_CHARS}
ENV VITE_AI_MAX_HISTORY_MESSAGES=${VITE_AI_MAX_HISTORY_MESSAGES}

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# production static runtime stage
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
