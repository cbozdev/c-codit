import { Link } from 'react-router-dom';
import { Logo } from '@/components/Logo';
import { ArrowLeft, Home } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-paper px-6 relative overflow-hidden">
      
      <div className="relative text-center max-w-md">
        <div className="mb-6">
          <Logo />
        </div>

        <div className="text-[120px] sm:text-[160px] font-bold leading-none text-iris-100 select-none tracking-tighter">
          404
        </div>
        <div className="-mt-8 sm:-mt-12">
          <h1 className="text-2xl sm:text-3xl font-semibold text-ink-950 tracking-tight">Page not found</h1>
          <p className="mt-3 text-ink-500 text-sm sm:text-base">
            We couldn't find what you were looking for. It may have been moved or removed.
          </p>
        </div>

        <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
          <Link to="/"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-iris-600 hover:bg-iris-700 text-white text-sm font-semibold transition">
            <Home className="h-4 w-4" /> Go home
          </Link>
          <button onClick={() => history.back()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-white hover:bg-ink-50 text-ink-950 text-sm font-medium border-2 border-ink-100 transition">
            <ArrowLeft className="h-4 w-4" /> Go back
          </button>
        </div>
      </div>
    </div>
  );
}
