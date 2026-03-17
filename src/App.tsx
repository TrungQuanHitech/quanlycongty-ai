import React, { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { onAuthStateChanged, User as FirebaseUser, signOut, signInAnonymously } from 'firebase/auth';
import { doc, getDoc, setDoc, collection, query, where, getDocs, limit, updateDoc, serverTimestamp, deleteDoc } from 'firebase/firestore';
import { auth, db, loginWithGoogle } from './firebase';
import { User, Role, Setting } from './types';
import { format } from 'date-fns';
import Layout from './components/Layout';
import SetupWizard from './components/SetupWizard';
import Tasks from './pages/Tasks';
import Records from './pages/Records';
import Invoices from './pages/Invoices';
import Personnel from './pages/Personnel';
import Settings from './pages/Settings';
import { Loader2, LogIn, ShieldAlert, LogOut, ShieldCheck, X, Key, User as UserIcon } from 'lucide-react';
import { appendRowToSheet } from './services/googleApi';

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [userData, setUserData] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSetupNeeded, setIsSetupNeeded] = useState(false);
  const [isSystemLocked, setIsSystemLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Direct Admin Login States
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [isLoggingInAdmin, setIsLoggingInAdmin] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setLoading(true);
      setError(null);
      
      if (currentUser) {
        // Check if setup is complete
        const setupRef = doc(db, 'internal_config', 'setup_complete');
        const setupSnap = await getDoc(setupRef);
        const setupComplete = setupSnap.exists();

        if (currentUser.isAnonymous) {
          try {
            // Check if this anonymous user has a valid admin session in Firestore
            const sessionRef = doc(db, 'admin_sessions', currentUser.uid);
            const sessionSnap = await getDoc(sessionRef);
            
            if (sessionSnap.exists()) {
              const adminUser: User = {
                uid: currentUser.uid,
                email: 'admin@system.local',
                displayName: 'Hệ Thống Admin',
                role: 'Admin',
                status: 'Đang làm việc',
                createdAt: new Date().toISOString(),
                lastLogin: new Date().toISOString()
              };
              setUserData(adminUser);
              setUser(currentUser);
              
              // If setup is not complete, allow Direct Admin to do it
              if (!setupComplete) {
                setIsSetupNeeded(true);
              }
            } else {
              // Anonymous but no session document found
              await signOut(auth);
              setUserData(null);
              setUser(null);
            }
          } catch (err) {
            console.error("Anonymous session check error:", err);
            await signOut(auth);
            setUserData(null);
            setUser(null);
          }
        } else {
          try {
            // 1. Check if user exists by email (Whitelist check)
            const usersRef = collection(db, 'users');
            const q = query(usersRef, where('email', '==', currentUser.email), limit(1));
            const querySnapshot = await getDocs(q);

            if (!querySnapshot.empty) {
              const userDoc = querySnapshot.docs[0];
              const existingData = userDoc.data() as User;
              const userRef = doc(db, 'users', userDoc.id);

              // Check status
              if (existingData.status === 'Tạm nghỉ' || existingData.status === 'Đã nghỉ việc') {
                await signOut(auth);
                setError("Tài khoản của bạn đã bị khóa hoặc ngừng hoạt động. Vui lòng liên hệ Quản lý.");
                setUserData(null);
                setUser(null);
              } else {
                // If setup is NOT complete, only allow Admin/Manager
                if (!setupComplete && existingData.role !== 'Admin' && existingData.role !== 'Quản lý') {
                  setIsSystemLocked(true);
                  setUser(currentUser);
                  setUserData(existingData);
                } else {
                  // Update UID and status if first time or "Chờ kích hoạt"
                  const updates: any = {
                    lastLogin: new Date().toISOString(),
                    displayName: currentUser.displayName || existingData.displayName
                  };

                  if (!existingData.uid || existingData.status === 'Chờ kích hoạt') {
                    updates.uid = currentUser.uid;
                    updates.status = 'Đang làm việc';
                  }

                  await updateDoc(userRef, updates);
                  
                  setUserData({ ...existingData, ...updates });
                  setUser(currentUser);
                  setIsSetupNeeded(!setupComplete && (existingData.role === 'Quản lý' || existingData.role === 'Admin'));
                }
              }
            } else {
              // Not in whitelist. Check if this is the first user ever
              if (!setupComplete) {
                // First user! They will be the admin
                setIsSetupNeeded(true);
                setUser(currentUser);
                setUserData({
                  uid: currentUser.uid,
                  email: currentUser.email || '',
                  displayName: currentUser.displayName || '',
                  role: 'Quản lý',
                  status: 'Đang làm việc',
                  createdAt: new Date().toISOString(),
                  lastLogin: new Date().toISOString()
                });
              } else {
                // Not in whitelist and setup is already done
                await signOut(auth);
                setError("Email này chưa được cấp quyền truy cập hệ thống. Vui lòng liên hệ Quản lý để thêm vào danh sách nhân sự.");
                setUserData(null);
                setUser(null);
              }
            }
          } catch (err: any) {
            console.error("Auth error:", err);
            setError("Đã xảy ra lỗi khi xác thực tài khoản.");
          }
        }
      } else {
        setUser(null);
        setUserData(null);
        setIsSetupNeeded(false);
        setIsSystemLocked(false);
      }
      setLoading(false);
  });

    return () => unsubscribe();
  }, []);

  const handleDirectAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    setIsLoggingInAdmin(true);

    try {
      // 0. Sign out current user first to avoid conflicts
      if (auth.currentUser) {
        await signOut(auth);
      }

      // 1. Sign in anonymously to get a UID for Firestore rules
      const cred = await signInAnonymously(auth);
      const uid = cred.user.uid;

      // 2. Attempt to create a session document. 
      // The Firestore rules will only allow this if the password matches internal_config/admin_auth
      try {
        await setDoc(doc(db, 'admin_sessions', uid), {
          username: adminUsername,
          password: adminPassword,
          createdAt: serverTimestamp()
        });

        // If successful, the user is now authorized as Admin in Firestore rules
        const adminUser: User = {
          uid: uid,
          email: 'admin@system.local',
          displayName: 'Hệ Thống Admin',
          role: 'Admin',
          status: 'Đang làm việc',
          createdAt: new Date().toISOString(),
          lastLogin: new Date().toISOString()
        };
        
        setUserData(adminUser);
        setUser(cred.user);
        setIsAdminModalOpen(false);
        setAdminUsername('');
        setAdminPassword('');
      } catch (err: any) {
        console.error("Direct admin login error:", err);
        if (err.code === 'auth/admin-restricted-operation' || err.code === 'auth/operation-not-allowed') {
          setAdminError("Lỗi: Tính năng đăng nhập Admin trực tiếp chưa được bật. Vui lòng bật 'Anonymous Authentication' trong Firebase Console (Authentication > Sign-in method).");
        } else if (err.code === 'permission-denied') {
          setAdminError("Tên đăng nhập hoặc mật khẩu không chính xác.");
        } else {
          setAdminError("Lỗi xác thực hệ thống: " + (err.message || "Không xác định"));
        }
        await signOut(auth);
      }
    } catch (err: any) {
      console.error("Admin login error:", err);
      if (err.code === 'auth/admin-restricted-operation' || err.code === 'auth/operation-not-allowed') {
        setAdminError("Lỗi: Tính năng đăng nhập Admin trực tiếp chưa được bật. Vui lòng bật 'Anonymous Authentication' trong Firebase Console (Authentication > Sign-in method).");
      } else {
        setAdminError("Lỗi kết nối hệ thống: " + (err.message || "Không xác định"));
      }
    } finally {
      setIsLoggingInAdmin(false);
    }
  };

  const handleLogout = async () => {
    if (user?.isAnonymous) {
      try {
        // Delete the session document before signing out
        await deleteDoc(doc(db, 'admin_sessions', user.uid));
      } catch (e) {
        console.error("Error deleting admin session:", e);
      }
    }
    await signOut(auth);
    setUserData(null);
    setUser(null);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (isSetupNeeded && user && userData) {
    return (
      <SetupWizard 
        userId={user.uid}
        userEmail={user.email || 'admin@system.local'}
        onComplete={() => {
          setIsSetupNeeded(false);
          window.location.reload(); // Reload to refresh all states
        }}
      />
    );
  }

  if (isSystemLocked && user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200 text-center max-w-md w-full">
          <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Hệ Thống Đang Cấu Hình</h1>
          <p className="text-slate-500 mb-6">
            Hệ thống hiện đang trong quá trình thiết lập ban đầu. Vui lòng quay lại sau khi Quản trị viên hoàn tất cài đặt.
          </p>
          <button
            onClick={handleLogout}
            className="w-full bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium py-2.5 px-4 rounded-lg transition-colors flex items-center justify-center"
          >
            <LogOut className="w-5 h-5 mr-2" /> Đăng xuất
          </button>
        </div>
      </div>
    );
  }

  if (!user && !userData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4 relative">
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200 text-center max-w-md w-full relative z-10">
          {error ? (
            <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4">
              <ShieldAlert className="w-8 h-8" />
            </div>
          ) : (
            <div className="w-16 h-16 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-4">
              <LogIn className="w-8 h-8" />
            </div>
          )}
          
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Hệ Thống Quản Lý</h1>
          
          {error ? (
            <div className="mb-6">
              <p className="text-red-600 font-medium mb-2">Truy cập bị từ chối</p>
              <p className="text-slate-500 text-sm">{error}</p>
            </div>
          ) : (
            <p className="text-slate-500 mb-6">Vui lòng đăng nhập để truy cập hệ thống</p>
          )}

          <button
            onClick={loginWithGoogle}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2.5 px-4 rounded-lg transition-colors flex items-center justify-center"
          >
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" className="w-5 h-5 mr-2" />
            {error ? 'Thử đăng nhập tài khoản khác' : 'Đăng nhập với Google'}
          </button>
          
          {error && (
            <button 
              onClick={() => setError(null)}
              className="mt-4 text-sm text-slate-400 hover:text-slate-600 flex items-center justify-center mx-auto"
            >
              Quay lại trang đăng nhập
            </button>
          )}
        </div>

        {/* Direct Admin Login Button */}
        <button 
          onClick={() => setIsAdminModalOpen(true)}
          className="fixed bottom-4 right-4 w-10 h-10 bg-slate-200 hover:bg-slate-300 text-slate-500 rounded-full flex items-center justify-center transition-all shadow-sm hover:shadow-md"
          title="Đăng nhập Admin trực tiếp"
        >
          <ShieldCheck className="w-5 h-5" />
        </button>

        {/* Admin Login Modal */}
        {isAdminModalOpen && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-xl shadow-xl max-w-sm w-full p-6 animate-in fade-in zoom-in duration-200">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-lg font-bold text-slate-900 flex items-center">
                  <ShieldCheck className="w-5 h-5 mr-2 text-blue-600" />
                  Đăng nhập Admin
                </h2>
                <button onClick={() => setIsAdminModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleDirectAdminLogin} className="space-y-4">
                {adminError && (
                  <div className="p-3 bg-red-50 border border-red-100 text-red-600 text-xs rounded-lg font-medium">
                    {adminError}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Tên đăng nhập</label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input 
                      type="text" 
                      required
                      value={adminUsername}
                      onChange={(e) => setAdminUsername(e.target.value)}
                      className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                      placeholder="administrator"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Mật khẩu</label>
                  <div className="relative">
                    <Key className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input 
                      type="password" 
                      required
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                      placeholder="••••••••"
                    />
                  </div>
                </div>
                <button 
                  type="submit"
                  disabled={isLoggingInAdmin}
                  className="w-full bg-slate-900 hover:bg-black text-white font-bold py-2.5 rounded-lg transition-colors flex items-center justify-center disabled:opacity-50"
                >
                  {isLoggingInAdmin ? <Loader2 className="w-5 h-5 animate-spin" /> : "Đăng nhập trực tiếp"}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout user={userData} onLogout={handleLogout} />}>
          <Route index element={<Navigate to="/tasks" replace />} />
          <Route path="tasks" element={<Tasks user={userData} />} />
          <Route path="records" element={<Records user={userData} />} />
          <Route path="invoices" element={<Invoices user={userData} />} />
          <Route path="personnel" element={<Personnel user={userData} />} />
          <Route path="settings" element={<Settings user={userData} />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

