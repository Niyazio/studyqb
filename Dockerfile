# StudyQB server (app + admin panel + API). Mount a persistent volume at /data.
FROM node:22-alpine
WORKDIR /app
COPY index.html styles.css config.js ./
COPY js ./js
COPY assets ./assets
COPY admin ./admin
COPY server ./server
ENV PORT=8080 DATA_DIR=/data
VOLUME ["/data"]
EXPOSE 8080
CMD ["node", "server/server.js"]
