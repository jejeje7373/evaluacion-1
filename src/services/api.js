import axios from 'axios';
import { normalizarOrigenProducto } from '../data/products.js';

const TOKEN_STORAGE_KEY = 'hh_jwt_token';

const readEnv = (key) => {
  try {
    return (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[key]) || '';
  } catch {
    return '';
  }
};

export const API_ENDPOINTS = {
  USUARIOS: readEnv('VITE_API_USUARIOS_URL'),
  CATEGORIAS: readEnv('VITE_API_CATEGORIAS_URL'),
  PRODUCTOS: readEnv('VITE_API_PRODUCTOS_URL'),
  VENTAS: readEnv('VITE_API_VENTAS_URL'),
  REPORTES: readEnv('VITE_API_REPORTES_URL')
};

export const apiClient = axios.create();

let memoryToken = '';
let unauthorizedHandler = null;

export const getAuthToken = () => {
  if (memoryToken) return memoryToken;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const stored = window.sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
      memoryToken = stored;
      return stored;
    }
  } catch {
    return memoryToken;
  }
  return '';
};

export const setAuthToken = (token) => {
  memoryToken = token || '';
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (memoryToken) {
        window.sessionStorage.setItem(TOKEN_STORAGE_KEY, memoryToken);
      } else {
        window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    }
  } catch {
    // Entorno sin sessionStorage
  }
};

export const clearAuthToken = () => {
  setAuthToken('');
};

export const setUnauthorizedHandler = (handler) => {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
};

apiClient.interceptors.request.use((config) => {
  const token = getAuthToken();
  const url = config?.url || '';
  const esAuthPublico = url.includes('/auth/login') || url.includes('/auth/register');
  if (token && !esAuthPublico) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || '';
    const esRutaAuthSinRedirect = url.includes('/auth/login') || url.includes('/auth/register') || url.includes('/auth/logout');
    if (status === 401 && !esRutaAuthSinRedirect && !error?.config?.skipAuthRedirect && unauthorizedHandler) {
      unauthorizedHandler(error);
    }
    return Promise.reject(error);
  }
);

export const obtenerMensajeError = (error, fallback = 'Ocurrió un error al comunicarse con el servidor.') => {
  const status = error?.response?.status;
  const serverMsg = error?.response?.data?.error || error?.response?.data?.message;
  if (serverMsg) return serverMsg;
  if (status === 401) return 'Tu sesión ha expirado o no estás autenticado (401).';
  if (status === 403) return 'No tienes permisos suficientes para realizar esta acción (403).';
  if (status === 404) return 'El recurso solicitado no fue encontrado (404).';
  if (status === 400) return 'Datos inválidos enviados al servidor (400).';
  return error?.message || fallback;
};

export const normalizarUsuario = (u) => {
  if (!u) return null;
  const rawRole = String(u.rol || u.role || 'CLIENTE').trim().toUpperCase();
  const normalizedRole = rawRole.startsWith('ROLE_') ? rawRole.slice(5) : rawRole;
  const rolFinal = normalizedRole === 'ADMIN'
    ? 'ADMIN'
    : (normalizedRole === 'VENDEDOR' ? 'VENDEDOR' : 'CLIENTE');
  return {
    ...u,
    rol: rolFinal,
    role: rolFinal,
    activo: u.activo !== false,
    historialVendedor: Boolean(u.historialVendedor)
  };
};

// ==========================================
// 1. MICROSERVICIO DE PRODUCTOS
// ==========================================
export const listarProductos = async (categoria = '') => {
  const params = categoria && categoria !== 'Todas' ? { categoria } : {};
  const { data } = await apiClient.get(API_ENDPOINTS.PRODUCTOS, { params });
  return Array.isArray(data) ? data.map(normalizarOrigenProducto) : [];
};

export const obtenerProductoPorCodigo = async (codigo) => {
  const { data } = await apiClient.get(`${API_ENDPOINTS.PRODUCTOS}/${encodeURIComponent(codigo)}`);
  return normalizarOrigenProducto(data);
};

export const registrarVisualizacionProducto = async (codigo) => {
  const { data } = await apiClient.post(
    `${API_ENDPOINTS.PRODUCTOS}/${encodeURIComponent(codigo)}/visualizacion`,
    null,
    { skipAuthRedirect: true }
  );
  return normalizarOrigenProducto(data);
};

export const crearProducto = async (producto) => {
  const { data } = await apiClient.post(API_ENDPOINTS.PRODUCTOS, producto);
  return normalizarOrigenProducto(data);
};

export const actualizarProducto = async (codigo, producto) => {
  const { data } = await apiClient.put(`${API_ENDPOINTS.PRODUCTOS}/${encodeURIComponent(codigo)}`, producto);
  return normalizarOrigenProducto(data);
};

export const eliminarProducto = async (codigo) => {
  await apiClient.delete(`${API_ENDPOINTS.PRODUCTOS}/${encodeURIComponent(codigo)}`);
};

export const restaurarCatalogo = async () => {
  const { data } = await apiClient.post(`${API_ENDPOINTS.PRODUCTOS}/reset`);
  return Array.isArray(data) ? data.map(normalizarOrigenProducto) : [];
};

// ==========================================
// 2. MICROSERVICIO DE CATEGORÍAS
// ==========================================
export const listarCategorias = async () => {
  const { data } = await apiClient.get(API_ENDPOINTS.CATEGORIAS);
  return Array.isArray(data) ? data : [];
};

export const crearCategoria = async (categoria) => {
  const { data } = await apiClient.post(API_ENDPOINTS.CATEGORIAS, categoria);
  return data;
};

export const actualizarCategoria = async (id, categoria) => {
  const { data } = await apiClient.put(`${API_ENDPOINTS.CATEGORIAS}/${id}`, categoria);
  return data;
};

export const eliminarCategoria = async (id) => {
  await apiClient.delete(`${API_ENDPOINTS.CATEGORIAS}/${id}`);
};

// ==========================================
// 3. MICROSERVICIO DE USUARIOS Y AUTH
// ==========================================
export const loginUsuario = async (email, password) => {
  const { data } = await apiClient.post(`${API_ENDPOINTS.USUARIOS}/auth/login`, { email, password });
  if (data?.token) {
    setAuthToken(data.token);
  }
  const user = normalizarUsuario(data?.user || data);
  return {
    token: data?.token || '',
    type: data?.type || 'Bearer',
    user
  };
};

export const registrarUsuario = async (usuario) => {
  const rolSolicitado = String(usuario.rol || usuario.role || 'CLIENTE').trim().toUpperCase();
  const rolPublico = rolSolicitado === 'VENDEDOR' ? 'VENDEDOR' : 'CLIENTE';
  const payload = {
    ...usuario,
    email: String(usuario.email || '').trim().toLowerCase(),
    role: rolPublico
  };
  delete payload.rol;
  const { data } = await apiClient.post(`${API_ENDPOINTS.USUARIOS}/auth/register`, payload);
  if (data?.token) {
    setAuthToken(data.token);
  }
  const user = normalizarUsuario(data?.user || data);
  return {
    token: data?.token || '',
    type: data?.type || 'Bearer',
    user
  };
};

export const obtenerUsuarioActual = async () => {
  const { data } = await apiClient.get(`${API_ENDPOINTS.USUARIOS}/auth/me`, { skipAuthRedirect: true });
  return normalizarUsuario(data);
};

export const logoutUsuario = async () => {
  const token = getAuthToken();
  try {
    if (token) {
      await apiClient.post(`${API_ENDPOINTS.USUARIOS}/auth/logout`);
    }
  } finally {
    clearAuthToken();
  }
};

export const listarUsuarios = async () => {
  const { data } = await apiClient.get(`${API_ENDPOINTS.USUARIOS}/users`);
  return Array.isArray(data) ? data.map(normalizarUsuario) : [];
};

export const crearUsuario = async (usuario) => {
  const rol = String(usuario.role ?? usuario.rol ?? 'CLIENTE').trim().toUpperCase().replace(/^ROLE_/, '');
  const rolValido = rol === 'ADMIN' ? 'ADMIN' : 'CLIENTE';
  const payload = {
    ...usuario,
    email: String(usuario.email || '').trim().toLowerCase(),
    role: rolValido
  };
  delete payload.rol;
  const { data } = await apiClient.post(`${API_ENDPOINTS.USUARIOS}/users`, payload);
  return normalizarUsuario(data);
};

export const actualizarUsuario = async (id, usuario) => {
  const payload = { ...usuario };
  const rawRole = usuario?.role ?? usuario?.rol ?? '';
  delete payload.rol;
  delete payload.role;
  if (payload.password !== undefined && String(payload.password).trim() === '') {
    delete payload.password;
  }
  if (typeof payload.email === 'string' && payload.email.trim() !== '') {
    payload.email = payload.email.trim().toLowerCase();
  }
  const rolNorm = String(rawRole).trim().toUpperCase().replace(/^ROLE_/, '');
  if (rolNorm === 'ADMIN' || rolNorm === 'CLIENTE') {
    payload.role = rolNorm;
  }
  const { data } = await apiClient.put(`${API_ENDPOINTS.USUARIOS}/users/${id}`, payload);
  return normalizarUsuario(data);
};

export const cambiarEstadoUsuario = async (id, activo) => {
  const { data } = await apiClient.patch(`${API_ENDPOINTS.USUARIOS}/users/${id}/estado`, { activo: Boolean(activo) });
  return normalizarUsuario(data);
};

export const eliminarUsuario = async (id) => {
  await apiClient.delete(`${API_ENDPOINTS.USUARIOS}/users/${id}`);
};

// ==========================================
// 4. MICROSERVICIO DE VENTAS / ÓRDENES
// ==========================================
export const listarOrdenes = async () => {
  const { data } = await apiClient.get(API_ENDPOINTS.VENTAS);
  return Array.isArray(data) ? data : [];
};

export const obtenerEstadisticasVentas = async () => {
  const { data } = await apiClient.get(`${API_ENDPOINTS.VENTAS}/stats`);
  return data;
};

export const crearOrdenCheckout = async (orden) => {
  const { data } = await apiClient.post(`${API_ENDPOINTS.VENTAS}/checkout`, orden);
  return data;
};

export const actualizarEstadoOrden = async (id, estado) => {
  const { data } = await apiClient.put(`${API_ENDPOINTS.VENTAS}/${id}`, { estado });
  return data;
};

// ==========================================
// 5. MICROSERVICIO DE REPORTES
// ==========================================
export const obtenerDashboardReportes = async () => {
  const { data } = await apiClient.get(`${API_ENDPOINTS.REPORTES}/dashboard`);
  return data;
};

export const listarReportes = async () => {
  const { data } = await apiClient.get(API_ENDPOINTS.REPORTES);
  return Array.isArray(data) ? data : [];
};

export const crearReporte = async (reporte) => {
  const { data } = await apiClient.post(API_ENDPOINTS.REPORTES, reporte);
  return data;
};

export const actualizarReporte = async (id, reporte) => {
  const { data } = await apiClient.put(`${API_ENDPOINTS.REPORTES}/${id}`, reporte);
  return data;
};

export const eliminarReporte = async (id) => {
  await apiClient.delete(`${API_ENDPOINTS.REPORTES}/${id}`);
};

export const reportarProductoMalEstado = async (reporte) => {
  const { data } = await apiClient.post(`${API_ENDPOINTS.REPORTES}/productos`, reporte, { skipAuthRedirect: true });
  return data;
};

export const listarReportesProductos = async () => {
  const { data } = await apiClient.get(`${API_ENDPOINTS.REPORTES}/productos`);
  return Array.isArray(data) ? data : [];
};

export const actualizarEstadoReporteProducto = async (id, estado) => {
  const { data } = await apiClient.patch(`${API_ENDPOINTS.REPORTES}/productos/${id}/estado`, { estado });
  return data;
};

export const eliminarReporteProducto = async (id) => {
  await apiClient.delete(`${API_ENDPOINTS.REPORTES}/productos/${id}`);
};
