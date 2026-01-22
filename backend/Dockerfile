# Backend Dockerfile
FROM node:20

# Cài đặt Python3, GCC/G++ cho C++, và OpenJDK cho Java
RUN apt-get update && apt-get install -y \
    python3 \
    build-essential \
    gcc \
    g++ \
    default-jdk \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 3001

CMD ["npm", "start"]
