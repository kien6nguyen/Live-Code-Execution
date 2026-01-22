# Frontend Dockerfile
FROM node:20

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 5173

# Sử dụng --host để Vite có thể lắng nghe từ bên ngoài container
CMD ["npm", "run", "dev", "--", "--host"]
