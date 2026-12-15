import 'swagger-ui-dist/swagger-ui.css';

const script = document.createElement('script');
script.src = '/swagger-ui-bundle.js';
script.onload = () =>
  window.SwaggerUIBundle({
    url: '/openapi.json',
    dom_id: '#swagger',
    validatorUrl: null,
  });
script.onerror = () => {
  document.querySelector('#swagger').textContent =
    'API documentation could not load. Refresh to retry.';
};
document.head.append(script);
