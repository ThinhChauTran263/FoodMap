# Web Next.js chạy trong Docker (chế độ dev) — để cả stack chạy chỉ bằng
# Docker Desktop, KHÔNG cần cài Node/Go trên máy.
# npm install diễn ra lúc build image (máy bạn có mạng — khác sandbox Claude).
FROM node:22-alpine
WORKDIR /app

COPY package.json ./
RUN npm install

COPY . .

EXPOSE 3000
# next dev: khởi động được kể cả khi còn lỗi type lặt vặt (hiện lỗi ngay
# trên trình duyệt/log — tiện cho lần nghiệm thu đầu tiên)
CMD ["npm", "run", "dev:docker"]
