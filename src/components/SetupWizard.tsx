import React, { useState } from 'react';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { Loader2, ShieldCheck, Globe, Key, CheckCircle2, ArrowRight, ArrowLeft } from 'lucide-react';

interface SetupWizardProps {
  onComplete: () => void;
  userEmail: string;
  userId: string;
}

export default function SetupWizard({ onComplete, userEmail, userId }: SetupWizardProps) {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form States
  const [companyName, setCompanyName] = useState('');
  const [groqApiKey, setGroqApiKey] = useState('');
  const [rootFolderId, setRootFolderId] = useState('');
  const [spreadsheetId, setSpreadsheetId] = useState('');
  const [adminUsername, setAdminUsername] = useState('administrator');
  const [adminPassword, setAdminPassword] = useState('');

  const handleCompleteSetup = async () => {
    setLoading(true);
    setError(null);
    try {
      // 1. Create User Profile (if not already created by App.tsx)
      const userRef = doc(db, 'users', userId);
      await setDoc(userRef, {
        uid: userId,
        email: userEmail,
        displayName: userEmail.split('@')[0],
        role: 'Quản lý',
        status: 'Đang làm việc',
        createdAt: new Date().toISOString(),
        lastLogin: new Date().toISOString()
      }, { merge: true });

      // 2. Create General Settings
      await setDoc(doc(db, 'settings', 'general'), {
        companyName,
        groqApiKey,
        rootFolderId,
        spreadsheetId,
        updatedAt: serverTimestamp()
      });

      // 3. Create Admin Auth for direct login
      await setDoc(doc(db, 'internal_config', 'admin_auth'), {
        username: adminUsername,
        password: adminPassword,
        updatedAt: new Date().toISOString()
      });

      // 4. Mark Setup as Complete
      await setDoc(doc(db, 'internal_config', 'setup_complete'), {
        completedAt: serverTimestamp(),
        completedBy: userId,
        companyName: companyName // Save company name here too for quick access
      });

      onComplete();
    } catch (err: any) {
      console.error("Setup error:", err);
      setError("Đã xảy ra lỗi trong quá trình cấu hình: " + (err.message || "Không xác định"));
    } finally {
      setLoading(false);
    }
  };

  const nextStep = () => setStep(s => s + 1);
  const prevStep = () => setStep(s => s - 1);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="max-w-2xl w-full bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 p-8 text-white text-center relative">
          <div className="absolute top-4 right-4 bg-blue-500 text-[10px] font-bold px-2 py-1 rounded uppercase tracking-wider">
            Thiết lập hệ thống
          </div>
          <ShieldCheck className="w-12 h-12 mx-auto mb-4 text-blue-400" />
          <h1 className="text-2xl font-bold">Chào mừng bạn!</h1>
          <p className="text-slate-400 text-sm mt-2">
            Bạn là người đầu tiên đăng nhập. Hãy hoàn thành các bước cấu hình sau để bắt đầu sử dụng phần mềm.
          </p>
        </div>

        {/* Progress Bar */}
        <div className="flex h-1 bg-slate-100">
          <div 
            className="bg-blue-500 transition-all duration-500" 
            style={{ width: `${(step / 4) * 100}%` }}
          />
        </div>

        {/* Steps Content */}
        <div className="p-8">
          {error && (
            <div className="mb-6 p-4 bg-red-50 border border-red-100 text-red-600 text-sm rounded-xl font-medium">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
              <div className="flex items-center gap-4 mb-2">
                <div className="w-10 h-10 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-900">Thông tin cơ bản</h2>
                  <p className="text-slate-500 text-xs">Tên công ty và nhận diện thương hiệu</p>
                </div>
              </div>
              
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase mb-2">Tên công ty / Tổ chức</label>
                <input 
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  placeholder="Ví dụ: Công ty TNHH ABC"
                />
              </div>

              <div className="pt-4">
                <button 
                  onClick={nextStep}
                  disabled={!companyName}
                  className="w-full bg-slate-900 hover:bg-black text-white font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  Tiếp theo <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-500">
              <div className="flex items-center gap-4 mb-2">
                <div className="w-10 h-10 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-900">Google Admin & Lưu trữ</h2>
                  <p className="text-slate-500 text-xs">Kết nối với hệ sinh thái Google</p>
                </div>
              </div>

              <div className="grid gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase mb-2">Groq API Key (AI Parsing)</label>
                  <input 
                    type="password"
                    value={groqApiKey}
                    onChange={(e) => setGroqApiKey(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm font-mono"
                    placeholder="gsk_..."
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase mb-2">Root Folder ID (Google Drive)</label>
                  <input 
                    type="text"
                    value={rootFolderId}
                    onChange={(e) => setRootFolderId(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm font-mono"
                    placeholder="1A2B3C..."
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase mb-2">Spreadsheet ID (Google Sheets)</label>
                  <input 
                    type="text"
                    value={spreadsheetId}
                    onChange={(e) => setSpreadsheetId(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm font-mono"
                    placeholder="1X2Y3Z..."
                  />
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button 
                  onClick={prevStep}
                  className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2"
                >
                  <ArrowLeft className="w-4 h-4" /> Quay lại
                </button>
                <button 
                  onClick={nextStep}
                  disabled={!groqApiKey || !rootFolderId || !spreadsheetId}
                  className="flex-[2] bg-slate-900 hover:bg-black text-white font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  Tiếp theo <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-500">
              <div className="flex items-center gap-4 mb-2">
                <div className="w-10 h-10 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center shrink-0">
                  <Key className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-900">Tài khoản Admin trực tiếp</h2>
                  <p className="text-slate-500 text-xs">Dùng để đăng nhập khi không có Google</p>
                </div>
              </div>

              <div className="grid gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase mb-2">Tên đăng nhập</label>
                  <input 
                    type="text"
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase mb-2">Mật khẩu Admin</label>
                  <input 
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="Nhập mật khẩu an toàn"
                  />
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button 
                  onClick={prevStep}
                  className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2"
                >
                  <ArrowLeft className="w-4 h-4" /> Quay lại
                </button>
                <button 
                  onClick={nextStep}
                  disabled={!adminUsername || !adminPassword}
                  className="flex-[2] bg-slate-900 hover:bg-black text-white font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  Xem lại <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-6 animate-in fade-in zoom-in duration-500 text-center">
              <div className="w-20 h-20 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              
              <div>
                <h2 className="text-xl font-bold text-slate-900">Sẵn sàng hoàn tất!</h2>
                <p className="text-slate-500 text-sm mt-2">
                  Mọi thông tin đã được ghi nhận. Hệ thống sẽ khởi tạo dữ liệu ngay sau khi bạn nhấn nút bên dưới.
                </p>
              </div>

              <div className="bg-slate-50 rounded-2xl p-6 text-left space-y-3 border border-slate-100">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-400">Công ty:</span>
                  <span className="font-semibold text-slate-700">{companyName}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-400">Admin Email:</span>
                  <span className="font-semibold text-slate-700">{userEmail}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-400">Direct Login:</span>
                  <span className="font-semibold text-slate-700">{adminUsername}</span>
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button 
                  onClick={prevStep}
                  disabled={loading}
                  className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <ArrowLeft className="w-4 h-4" /> Quay lại
                </button>
                <button 
                  onClick={handleCompleteSetup}
                  disabled={loading}
                  className="flex-[2] bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-50 shadow-lg shadow-blue-200"
                >
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Hoàn tất & Bắt đầu"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Info */}
        <div className="p-6 bg-slate-50 border-t border-slate-100 text-center">
          <p className="text-[10px] text-slate-400 uppercase tracking-widest font-bold">
            Hệ thống quản lý doanh nghiệp v1.0
          </p>
        </div>
      </div>
    </div>
  );
}
