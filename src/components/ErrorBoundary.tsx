import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Đã xảy ra lỗi kết nối dữ liệu.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Ứng dụng gặp sự cố kết nối Firebase. Vui lòng thử tải lại.';
      if (this.state.message.includes('Missing or insufficient permissions')) {
        friendly = 'Tài khoản chưa đủ quyền truy cập dữ liệu hoặc email chưa được xác minh.';
      }
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#070a0f] px-4 text-[#eef2f6]">
          <div className="w-full max-w-[420px] rounded-[20px] border border-[#2c3a4e] bg-[#10161e] p-6 text-center shadow-2xl">
            <h1 className="text-base font-bold text-white">Không thể tải dữ liệu</h1>
            <p className="mt-2 text-xs leading-relaxed text-[#9fb0c3]">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 min-h-[40px] rounded-[10px] bg-[#f59e0b] px-4 text-xs font-bold text-[#090d12] hover:bg-[#fbbf24]"
            >
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
