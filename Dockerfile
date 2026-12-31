FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY --chown=node:node server.mjs ./
COPY --chown=node:node server ./server
COPY --chown=node:node public ./public
COPY --chown=node:node updater ./updater
RUN mkdir /app/data /updates /backups
RUN chown node:root /updates && chmod 0770 /updates && chmod 0700 /backups
RUN chown node:node /app/data
LABEL org.opencontainers.image.version="1.9.13" io.amazon-work.data-schema="1" io.amazon-work.release-notes="大肥鱼工作台、跨板块任务实时跟踪与手动介入、面板透明度和线性模糊"
USER node
LABEL org.opencontainers.image.source="https://github.com/canmingwei27-star/Amazon-work-web"
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]

