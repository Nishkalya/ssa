FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install --legacy-peer-deps

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
ENV TALLY_XML_SERVER_URL=http://103.49.124.156:9472
ENV TALLY_CLOUD_URL=https://shobhit.tallycloud.in
ENV TALLY_COMPANY_NAME="Shobhit Enterprises"
ENV TALLY_SERVER_NAME=WIN-1RM12NA6Q6E
ENV TALLY_GATEWAY_ADDRESS=103.49.124.155:20210
ENV TALLY_DATA_PATH="D:\clients\ShobhitEnterprises\FileManager\Data"
ENV ALLOWED_TALLY_HOSTS=shobhit.tallycloud.in,*.tallycloud.in,103.49.124.156,103.49.124.156:9472,103.49.124.155
ENV TALLY_PROXY_TIMEOUT_MS=8000
EXPOSE 3000

CMD ["node", "dist/server.mjs"]
