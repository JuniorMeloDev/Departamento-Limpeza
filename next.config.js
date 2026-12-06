export default {
  devIndicators: false,
  serverExternalPackages: ['pdfkit', 'exceljs'],
  outputFileTracingIncludes: {
    '/api/eventos/*/escala/*': ['./node_modules/pdfkit/js/data/**/*', './node_modules/pdfkit/js/standard-fonts/**/*'],
  },
};
