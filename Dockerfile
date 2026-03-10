# Node.js 20 LTS
FROM node:20-alpine

WORKDIR /app

# Install system deps for sharp, pdf2pic, etc.
RUN apk add --no-cache \
    bash \
    libc6-compat \
    vips \
    imagemagick \
    tesseract-ocr

COPY package*.json ./

RUN npm install --production

COPY . .

ENV NODE_ENV=production

# Expose default port
EXPOSE 4000

CMD ["npm", "run", "start:prod"]
