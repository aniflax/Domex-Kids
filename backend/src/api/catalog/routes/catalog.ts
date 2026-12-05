export default {
  routes: [
    { method: 'GET', path: '/catalog/home', handler: 'catalog.home', config: {} },
    { method: 'GET', path: '/catalog/products', handler: 'catalog.products', config: { auth: false } },
    { method: 'GET', path: '/catalog/category/:documentId', handler: 'catalog.category', config: {} },
    { method: 'POST', path: '/catalog/unlock/code', handler: 'catalog.unlockCode', config: {} },
    { method: 'POST', path: '/catalog/unlock/scan', handler: 'catalog.unlockScan', config: {} },
    { method: 'GET', path: '/catalog/cart', handler: 'catalog.getCart', config: {} },
    { method: 'POST', path: '/catalog/cart', handler: 'catalog.addToCart', config: {} },
    { method: 'PATCH', path: '/catalog/cart/:id', handler: 'catalog.updateCart', config: {} },
    { method: 'DELETE', path: '/catalog/cart/:id', handler: 'catalog.removeCart', config: {} },
    { method: 'POST', path: '/catalog/request', handler: 'catalog.request', config: {} },
    { method: 'GET', path: '/catalog/orders', handler: 'catalog.myOrders', config: {} },
  ],
};
