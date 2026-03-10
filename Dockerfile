# Node.js 20 LTS
FROM node:20-alpine

WORKDIR /app

# Install system deps for sharp, pdf2pic, etc.
RUN apk add --no-cache \
    bash \
    libc6-compat \
    vips \
    imagemagick \
    tesseract-ocr \
    openssl

COPY package*.json ./

# Prisma schema is needed during `npm install` because `postinstall` runs `prisma generate`.
COPY prisma ./prisma

RUN npm ci --omit=dev

COPY . .

ENV NODE_ENV=production

# Expose default port
EXPOSE 4000

CMD ["npm", "run", "start:prod"]
