FROM node:20-alpine

WORKDIR /app

# Copy package.json và package-lock.json
COPY package*.json /app/

# Cài đặt các dependencies
RUN npm install

# Copy toàn bộ mã nguồn vào container
COPY . /app/

# Port chạy Vite dev server
EXPOSE 5173

# Chạy Vite dev server ở chế độ host để expose port ra ngoài docker container
CMD ["npm", "run", "dev", "--", "--host"]
