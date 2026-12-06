import './globals.css';

export const metadata = {
  title: { default: 'Departamento de Limpeza', template: '%s | Departamento de Limpeza' },
  description: 'Inscrições e escalas de voluntários para eventos.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
