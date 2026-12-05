import { useDeliveryStatus } from '../context/DeliveryStatusContext';
import { useDeliveryUser } from '../context/DeliveryUserContext';
import { useLanguage } from '../../../context/LanguageContext';
import LanguageSelector from '../../../components/LanguageSelector';

interface DeliveryHeaderProps {
  userName?: string;
}

export default function DeliveryHeader({ userName }: DeliveryHeaderProps) {
  const { isOnline, setIsOnline } = useDeliveryStatus();
  const { userName: contextUserName } = useDeliveryUser();
  const { t } = useLanguage();
  const displayName = userName || contextUserName;

  return (
    <div className="bg-white shadow-sm">
      {/* Offline Banner */}
      {!isOnline && (
        <div className="px-4 py-2 bg-neutral-500 text-white text-xs font-medium text-center">
          {t("delivery.offDuty", "Offline")}
        </div>
      )}
      
      {/* Header Content */}
      <div className="px-4 py-3">
        {/* App Title and Language Selector */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <img
              src="/exnshop_logo.png"
              alt="Exnshop"
              className="w-10 h-10 object-contain rounded-lg"
            />
            <div className="flex flex-col leading-tight">
              <span className={`text-[18px] font-extrabold ${isOnline ? 'text-primary' : 'text-neutral-500'}`}>Exnshop</span>
              <span className={`text-[18px] font-extrabold ${isOnline ? 'text-primary' : 'text-neutral-500'}`}>Delivery</span>
            </div>
          </div>
          <div className="scale-90 origin-right">
            <LanguageSelector variant="dropdown" />
          </div>
        </div>
        
        {/* User Info Bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {/* Profile Icon */}
            <div className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
              isOnline ? 'bg-primary' : 'bg-neutral-400'
            }`}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="12" cy="8" r="4" stroke="white" strokeWidth="2" fill="none"/>
                <path d="M4 20c0-4 3.5-7 8-7s8 3 8 7" stroke="white" strokeWidth="2" strokeLinecap="round" fill="none"/>
              </svg>
            </div>
            <div className="flex flex-col">
              <span className="text-neutral-700 text-sm">{t("common.welcome", "Welcome!")}</span>
              <span className="text-neutral-900 text-xs font-medium">{displayName}</span>
            </div>
          </div>
          
          {/* Toggle Switch */}
          <button
            onClick={() => setIsOnline(!isOnline)}
            className={`relative w-12 h-6 rounded-full transition-colors ${
              isOnline ? 'bg-primary' : 'bg-neutral-300'
            }`}
          >
            <div
              className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform ${
                isOnline ? 'translate-x-6' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
}
