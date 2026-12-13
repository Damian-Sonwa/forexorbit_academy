/**
 * MarketSignal Component
 * Displays market notes posted by instructors. These are not prices from the simulator.
 */

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSocket } from '@/hooks/useSocket';
import { useAuth } from '@/hooks/useAuth';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

export default function MarketSignal() {
  const { isAuthenticated } = useAuth();
  const { marketSignal, connected, socket } = useSocket();
  const [signalHistory, setSignalHistory] = useState<Array<{ time: string; price: number }>>([]);

  useEffect(() => {
    if (!socket || !connected) return;
    socket.emit('subscribeMarketSignals');
    return () => {
      socket.emit('unsubscribeMarketSignals');
    };
  }, [socket, connected]);

  useEffect(() => {
    if (marketSignal) {
      setSignalHistory((prev) => {
        const newHistory = [
          ...prev,
          { time: new Date(marketSignal.timestamp).toLocaleTimeString(), price: parseFloat(marketSignal.price) },
        ];
        // Keep only last 20 points
        return newHistory.slice(-20);
      });
    }
  }, [marketSignal]);

  if (!isAuthenticated) {
    return (
      <div className="card">
        <h3 className="text-lg font-semibold mb-4">Market Signals</h3>
        <p className="text-gray-500 text-sm mb-3">Sign in to see notes from instructors.</p>
        <Link href="/login" className="text-primary-600 text-sm font-medium hover:underline">
          Log in
        </Link>
      </div>
    );
  }

  if (!connected) {
    return (
      <div className="card">
        <h3 className="text-lg font-semibold mb-4">Market Signals</h3>
        <p className="text-gray-500 text-sm">Connecting to market data...</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-xl font-bold text-gray-900">Instructor Market Signals</h3>
        <div className={`w-3 h-3 rounded-full ${connected ? 'bg-green-500 animate-pulse' : 'bg-gray-400'}`} />
      </div>

      {marketSignal && (
        <div className="mb-6 p-4 bg-surface-2 rounded-xl border border-line">
          <div className="flex items-center justify-between mb-3">
            <span className="text-2xl font-bold text-gray-900">{marketSignal.symbol}</span>
            <span
              className={`px-4 py-1.5 rounded-full text-xs font-bold ${
                marketSignal.type === 'buy'
                  ? 'border chip-up'
                  : 'border chip-down'
              }`}
            >
              {marketSignal.type.toUpperCase()}
            </span>
          </div>
          <p className="text-4xl font-bold text-ink mb-2 num">{marketSignal.price}</p>
          <p className="text-xs text-gray-500">
            {new Date(marketSignal.timestamp).toLocaleString()}
          </p>
        </div>
      )}

      {signalHistory.length > 0 && (
        <div className="h-48 bg-gray-50 rounded-xl p-2">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={signalHistory}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--fo-line)" />
              <XAxis dataKey="time" tick={{ fontSize: 10 }} stroke="var(--fo-text-subtle)" />
              <YAxis tick={{ fontSize: 10 }} stroke="var(--fo-text-subtle)" />
              <Tooltip 
                contentStyle={{ 
                  backgroundColor: 'var(--fo-surface-1)', 
                  border: '1px solid var(--fo-line-strong)',
                  color: 'var(--fo-text)',
                  borderRadius: '8px',
                  padding: '8px'
                }} 
              />
              <Line 
                type="monotone" 
                dataKey="price" 
                stroke="var(--fo-brand)" 
                strokeWidth={3} 
                dot={false}
                activeDot={{ r: 6, fill: 'var(--fo-brand)' }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {!marketSignal && signalHistory.length === 0 && (
        <div className="text-center py-12">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 mb-3"></div>
          <p className="text-gray-500 text-sm font-medium">Waiting for market signals...</p>
        </div>
      )}
    </div>
  );
}

