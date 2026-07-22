import { useEffect, useState } from 'react';
import { WifiOff, Wifi } from 'lucide-react';

export default function ConnectionBanner() {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [restabelecida, setRestabelecida] = useState(false);

  useEffect(() => {
    const ficouOnline = () => {
      setOnline(true);
      setRestabelecida(true);
      window.setTimeout(() => setRestabelecida(false), 4000);
    };
    const ficouOffline = () => setOnline(false);
    window.addEventListener('online', ficouOnline);
    window.addEventListener('offline', ficouOffline);
    return () => {
      window.removeEventListener('online', ficouOnline);
      window.removeEventListener('offline', ficouOffline);
    };
  }, []);

  if (online && !restabelecida) return null;
  return (
    <div className={`px-4 py-2 text-sm flex items-center justify-center gap-2 ${
      online ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-950'
    }`} role="status">
      {online ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
      {online
        ? 'Conexão restabelecida. Você já pode tentar salvar novamente.'
        : 'Conexão instável ou indisponível. Os formulários abertos serão preservados neste dispositivo.'}
    </div>
  );
}
