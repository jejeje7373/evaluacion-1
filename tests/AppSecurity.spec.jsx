import React from 'react';
import App from '../src/App.jsx';
import { apiClient, clearAuthToken, setAuthToken, getAuthToken } from '../src/services/api.js';
import { setupTestContainer, cleanupTestContainer, render, fireClick, fireChange, fireSubmit } from './test-utils.js';

describe('Seguridad de Rutas e Integración Backend en App.jsx', () => {
  let container;

  beforeEach(() => {
    container = setupTestContainer();
    clearAuthToken();
    sessionStorage.clear();
  });

  afterEach(() => {
    clearAuthToken();
    sessionStorage.clear();
    cleanupTestContainer();
  });

  it('1. [RUTA PROTEGIDA] Debe bloquear el panel admin a usuarios sin sesión autenticada (401)', async () => {
    spyOn(apiClient, 'get').and.resolveTo({ data: [] });

    render(<App initialView="admin" initialUser={null} />);
    await new Promise(r => setTimeout(r, 20));

    expect(container.querySelector('[data-testid="protected-route-unauth"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="admin-panel"]')).toBeNull();
  });

  it('2. [RBAC CLIENTE] Debe denegar acceso al panel admin a un usuario con rol CLIENTE aunque navegue a #admin (403)', async () => {
    spyOn(apiClient, 'get').and.resolveTo({ data: [] });

    render(
      <App
        initialView="admin"
        initialUser={{ id: 2, nombre: 'Catalina Cliente', email: 'cliente@huertohogar.cl', rol: 'CLIENTE' }}
      />
    );
    await new Promise(r => setTimeout(r, 20));

    const forbidden = container.querySelector('[data-testid="protected-route-forbidden"]');
    expect(forbidden).not.toBeNull();
    expect(forbidden.textContent).toContain('403');
    expect(container.querySelector('[data-testid="admin-panel"]')).toBeNull();
  });

  it('3. [RBAC ADMIN] Debe permitir ingresar al panel admin y cargar solo endpoints de ADMIN sin llamar /orders ni /dashboard', async () => {
    const getSpy = spyOn(apiClient, 'get').and.callFake((url) => {
      if (url.includes('/products')) {
        return Promise.resolve({ data: [{ codigo: 'FR001', nombre: 'Manzanas Fuji', categoria: 'Frutas Frescas', precio: 1200, unidad: 'kilo', stock: 20 }] });
      }
      return Promise.resolve({ data: [] });
    });

    render(
      <App
        initialView="admin"
        initialUser={{ id: 1, nombre: 'Admin Principal', email: 'admin@huertohogar.cl', rol: 'ADMIN' }}
      />
    );
    await new Promise(r => setTimeout(r, 30));

    expect(container.querySelector('[data-testid="admin-panel"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="tab-ventas"]')).toBeNull();
    const urls = getSpy.calls.allArgs().map(a => a[0]);
    expect(urls.some(u => u.includes('/users'))).toBe(true);
    expect(urls.some(u => u.includes('/reports/productos'))).toBe(true);
    expect(urls.some(u => u.includes('/orders'))).toBe(false);
    expect(urls.some(u => u.includes('/dashboard'))).toBe(false);
  });

  it('4. [ESTADOS DE CARGA Y ERROR] Debe mostrar banner de error con botón Reintentar si falla la carga del catálogo', async () => {
    const getSpy = spyOn(apiClient, 'get').and.callFake((url) => {
      if (url.includes('/products')) {
        return Promise.reject({ response: { status: 503, data: { error: 'Microservicio de productos no disponible' } } });
      }
      return Promise.resolve({ data: [] });
    });

    render(<App initialView="catalogo" initialUser={null} />);
    await new Promise(r => setTimeout(r, 30));

    const banner = container.querySelector('[data-testid="catalog-error-banner"]');
    expect(banner).not.toBeNull();
    expect(banner.textContent).toContain('Microservicio de productos no disponible');

    // Al pulsar Reintentar vuelve a consultar la API
    getSpy.and.resolveTo({ data: [{ codigo: 'FR001', nombre: 'Manzanas Fuji', categoria: 'Frutas Frescas', precio: 1200, unidad: 'kilo', stock: 10 }] });
    fireClick(container.querySelector('[data-testid="btn-retry-catalog"]'));
    await new Promise(r => setTimeout(r, 30));

    expect(container.querySelector('[data-testid="catalog-error-banner"]')).toBeNull();
    expect(container.textContent).toContain('Manzanas Fuji');
  });

  it('5. [RBAC VENDEDOR] Debe permitir acceso a VENDEDOR para publicar frutas y ver estadísticas sin llamar a /users', async () => {
    const getSpy = spyOn(apiClient, 'get').and.callFake((url) => {
      if (url.includes('/products')) {
        return Promise.resolve({
          data: [{ codigo: 'FR001', nombre: 'Manzanas Fuji', categoria: 'Frutas Frescas', precio: 1200, unidad: 'kilo', stock: 20, visualizaciones: 85, atributo: 'Limache' }]
        });
      }
      if (url.includes('/dashboard')) {
        return Promise.resolve({ data: { totalIngresos: 4800, totalOrdenes: 1, totalUnidadesVendidas: 4, totalVisualizaciones: 85 } });
      }
      return Promise.resolve({ data: [] });
    });

    render(
      <App
        initialView="admin"
        initialUser={{ id: 3, nombre: 'Matías Vendedor', email: 'vendedor@huertohogar.cl', rol: 'VENDEDOR' }}
      />
    );
    await new Promise(r => setTimeout(r, 30));

    expect(container.querySelector('[data-testid="admin-panel"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="tab-ventas"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="tab-usuarios"]')).toBeNull();
    expect(container.querySelector('[data-testid="tab-categorias"]')).toBeNull();
    expect(getSpy).not.toHaveBeenCalledWith('http://api.test/usuarios/api/users');
  });

  it('6. [LOGOUT RESILIENTE] Debe limpiar sesión y token aunque falle POST /auth/logout en el backend', async () => {
    setAuthToken('jwt-activo-logout');
    spyOn(apiClient, 'get').and.resolveTo({ data: [] });
    spyOn(apiClient, 'post').and.rejectWith(new Error('Network Error'));

    render(
      <App
        initialView="admin"
        initialUser={{ id: 1, nombre: 'Admin Principal', email: 'admin@huertohogar.cl', rol: 'ADMIN' }}
      />
    );
    await new Promise(r => setTimeout(r, 20));

    const logoutBtn = container.querySelector('[data-testid="logout-button"]');
    expect(logoutBtn).not.toBeNull();
    fireClick(logoutBtn);
    await new Promise(r => setTimeout(r, 30));

    expect(getAuthToken()).toBe('');
    expect(container.querySelector('[data-testid="user-greeting"]')).toBeNull();
    expect(container.querySelector('[data-testid="nav-login"]')).not.toBeNull();
  });

  it('7. [CARGA FRÍA DE /auth/me] Debe hidratar usuario desde /auth/me solo cuando el token sigue vigente', async () => {
    let resolverMe;
    const promesaMe = new Promise((res) => { resolverMe = res; });
    setAuthToken('jwt-previo');

    spyOn(apiClient, 'get').and.callFake((url) => {
      if (url.includes('/auth/me')) {
        return promesaMe;
      }
      return Promise.resolve({ data: [] });
    });

    render(<App initialView="catalogo" initialUser={null} />);
    await new Promise(r => setTimeout(r, 15));

    resolverMe({ data: { id: 12, nombre: 'Rosa Hidratada', email: 'rosa@h.cl', role: 'CLIENTE' } });
    await new Promise(r => setTimeout(r, 30));

    expect(container.querySelector('[data-testid="user-greeting"]').textContent).toContain('Rosa Hidratada');
  });

  it('8. [CARRERA /auth/me CONTRA CAMBIO DE SESIÓN] No debe sobrescribir una sesión nueva cuando un /auth/me previo resuelve tarde', async () => {
    let resolverMe;
    const promesaMe = new Promise((res) => { resolverMe = res; });
    setAuthToken('jwt-viejo');

    spyOn(apiClient, 'get').and.callFake((url) => {
      if (url.includes('/auth/me')) {
        return promesaMe;
      }
      return Promise.resolve({ data: [] });
    });
    spyOn(apiClient, 'post').and.resolveTo({
      data: {
        token: 'jwt-nuevo',
        user: { id: 20, nombre: 'Usuario Nuevo', email: 'nuevo@h.cl', role: 'CLIENTE' }
      }
    });

    render(<App initialView="catalogo" initialUser={null} />);
    await new Promise(r => setTimeout(r, 15));

    fireClick(container.querySelector('[data-testid="nav-login"]'));
    fireChange(container.querySelector('[data-testid="input-email"]'), 'nuevo@h.cl');
    fireChange(container.querySelector('[data-testid="input-password"]'), 'Clave123*');
    fireSubmit(container.querySelector('[data-testid="login-form"]'));
    await new Promise(r => setTimeout(r, 30));

    expect(container.querySelector('[data-testid="user-greeting"]').textContent).toContain('Usuario Nuevo');

    resolverMe({ data: { id: 99, nombre: 'Admin Fantasma', email: 'viejo@h.cl', role: 'ADMIN' } });
    await new Promise(r => setTimeout(r, 30));

    const greeting = container.querySelector('[data-testid="user-greeting"]').textContent;
    expect(greeting).toContain('Usuario Nuevo');
    expect(greeting).not.toContain('Admin Fantasma');
  });

  it('9. [CAMBIO VENDEDOR A -> VENDEDOR B Y ERROR DE REPORTES] Limpia estado previo al cambiar cuenta sin logout y propaga fallos de /reports/productos', async () => {
    let ordersResponse = [
      {
        id: 101,
        nombreCliente: 'ClienteA',
        emailCliente: 'ca@h.cl',
        regionDestino: 'RM',
        comunaDestino: 'Santiago',
        total: 1200,
        estado: 'CONFIRMADA',
        detalles: [{ codigoProducto: 'FR001', nombreProducto: 'Manzanas', cantidad: 1 }]
      }
    ];
    let ordersCalls = 0;

    spyOn(apiClient, 'get').and.callFake((url) => {
      if (url.includes('/orders')) {
        ordersCalls += 1;
        return Promise.resolve({ data: ordersResponse });
      }
      return Promise.resolve({ data: [] });
    });
    let loginCallCount = 0;
    spyOn(apiClient, 'post').and.callFake(() => {
      loginCallCount += 1;
      if (loginCallCount === 1) {
        return Promise.resolve({
          data: {
            token: 'jwt-vend-a',
            user: { id: 8, nombre: 'Vend A', email: 'va@h.cl', role: 'VENDEDOR' }
          }
        });
      }
      return Promise.resolve({
        data: {
          token: 'jwt-vend-b',
          user: { id: 9, nombre: 'Vend B', email: 'vb@h.cl', role: 'VENDEDOR' }
        }
      });
    });

    render(<App />);
    await new Promise(r => setTimeout(r, 20));

    fireClick(container.querySelector('[data-testid="nav-login"]'));
    fireChange(container.querySelector('[data-testid="input-email"]'), 'va@h.cl');
    fireChange(container.querySelector('[data-testid="input-password"]'), 'Clave123*');
    fireSubmit(container.querySelector('[data-testid="login-form"]'));
    await new Promise(r => setTimeout(r, 40));

    fireClick(container.querySelector('[data-testid="tab-ventas"]'));
    expect(container.querySelector('[data-testid="order-row-101"]')).not.toBeNull();
    const callsAntes = ordersCalls;

    window.history.pushState({ view: 'login', codigo: null }, '', '#login');
    window.dispatchEvent(new PopStateEvent('popstate', { state: { view: 'login', codigo: null } }));
    await new Promise(r => setTimeout(r, 20));

    ordersResponse = [];
    fireChange(container.querySelector('[data-testid="input-email"]'), 'vb@h.cl');
    fireChange(container.querySelector('[data-testid="input-password"]'), 'Clave123*');
    fireSubmit(container.querySelector('[data-testid="login-form"]'));
    await new Promise(r => setTimeout(r, 40));

    fireClick(container.querySelector('[data-testid="tab-ventas"]'));
    expect(container.querySelector('[data-testid="order-row-101"]')).toBeNull();
    expect(ordersCalls).toBeGreaterThan(callsAntes);
  });

  it('9b. [ERROR /reports/productos EN ADMIN] Propaga fallo de listarReportesProductos() a admin-error en rol ADMIN', async () => {
    spyOn(apiClient, 'get').and.callFake((url) => {
      if (url.includes('/reports/productos')) {
        return Promise.reject({ response: { status: 503, data: { error: 'ms-reportes caído' } } });
      }
      return Promise.resolve({ data: [] });
    });

    render(
      <App
        initialView="admin"
        initialUser={{ id: 1, nombre: 'Admin', email: 'admin@huertohogar.cl', rol: 'ADMIN' }}
      />
    );
    await new Promise(r => setTimeout(r, 40));

    const errBanner = container.querySelector('[data-testid="admin-error"]');
    expect(errBanner).not.toBeNull();
    expect(errBanner.textContent).toContain('ms-reportes caído');
  });

  it('10. [TOPE DE STOCK Y DESALOJO EN CARRITO] Topa cantidad al stock y desaloja ítems sin stock o eliminados', async () => {
    const prodInicial = {
      codigo: 'FR001',
      nombre: 'Manzanas Fuji',
      categoria: 'Frutas Frescas',
      precio: 1200,
      unidad: 'kilo',
      stock: 2,
      atributo: 'Limache, V Región',
      descripcion: 'Dulces'
    };

    spyOn(apiClient, 'get').and.callFake((url) => {
      if (url.includes('/products')) {
        return Promise.resolve({ data: [prodInicial] });
      }
      return Promise.resolve({ data: [] });
    });
    spyOn(apiClient, 'put').and.resolveTo({ data: { ...prodInicial, stock: 0 } });
    spyOn(apiClient, 'post').and.resolveTo({ data: [] });
    spyOn(window, 'confirm').and.returnValue(true);

    render(
      <App
        initialView="catalogo"
        initialUser={{ id: 1, nombre: 'Admin', email: 'admin@huertohogar.cl', rol: 'ADMIN' }}
      />
    );
    await new Promise(r => setTimeout(r, 30));

    fireClick(container.querySelector('[data-testid="btn-increment"]'));
    fireClick(container.querySelector('[data-testid="btn-add-cart"]'));
    fireClick(container.querySelector('[data-testid="btn-add-cart"]'));
    expect(container.querySelector('[data-testid="cart-badge"]').textContent).toBe('2');

    // Actualizar producto a stock 0 desde Admin debe desalojarlo del carrito
    fireClick(container.querySelector('[data-testid="nav-admin"]'));
    await new Promise(r => setTimeout(r, 30));
    fireClick(container.querySelector('[data-testid="btn-edit-FR001"]'));
    fireChange(container.querySelector('[data-testid="input-stock"]'), '0');
    fireSubmit(container.querySelector('[data-testid="admin-product-form"]'));
    await new Promise(r => setTimeout(r, 30));
    expect(container.querySelector('[data-testid="cart-badge"]').textContent).toBe('0');

    // Restaurar producto con stock 3, agregar 1 y restablecer catálogo vacío -> desaloja por eliminación
    apiClient.put.and.resolveTo({ data: { ...prodInicial, stock: 3 } });
    fireClick(container.querySelector('[data-testid="btn-edit-FR001"]'));
    fireChange(container.querySelector('[data-testid="input-stock"]'), '3');
    fireSubmit(container.querySelector('[data-testid="admin-product-form"]'));
    await new Promise(r => setTimeout(r, 30));

    fireClick(container.querySelector('[data-testid="nav-catalogo"]'));
    await new Promise(r => setTimeout(r, 20));
    fireClick(container.querySelector('[data-testid="btn-add-cart"]'));
    expect(container.querySelector('[data-testid="cart-badge"]').textContent).toBe('1');

    fireClick(container.querySelector('[data-testid="nav-admin"]'));
    await new Promise(r => setTimeout(r, 30));
    fireClick(container.querySelector('[data-testid="btn-reset-defaults"]'));
    await new Promise(r => setTimeout(r, 30));
    expect(container.querySelector('[data-testid="cart-badge"]').textContent).toBe('0');
  });
});
