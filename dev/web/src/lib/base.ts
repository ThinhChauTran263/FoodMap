// Base URL dùng chung — tách file riêng để stores và api import
// mà không tạo vòng import lẫn nhau.
export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? '/api/v1';
