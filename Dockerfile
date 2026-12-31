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
LABEL org.opencontainers.image.version="1.9.12" io.amazon-work.data-schema="1" io.amazon-work.release-notes="工作台对话与 AI 任务控制、实时费用和余额、Listing 变体与禁词局部修复"
USER node
LABEL org.opencontainers.image.source="https://github.com/canmingwei27-star/Amazon-work-web"
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]

