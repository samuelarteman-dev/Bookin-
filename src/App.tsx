import { BrowserRouter, Route, Routes } from "react-router-dom";
import { StoreProvider } from "./state/store";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { OfflineBanner } from "./components/ui/OfflineBanner";
import { StorageBanner } from "./components/ui/StorageBanner";
import { TabBar } from "./components/ui/TabBar";
import { LibraryScreen } from "./components/library/LibraryScreen";
import { RecosScreen } from "./components/recos/RecosScreen";
import { ProfileScreen } from "./components/profile/ProfileScreen";
import { BookScreen } from "./components/book/BookScreen";

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <BrowserRouter>
          <OfflineBanner />
          <StorageBanner />
          <main className="max-w-2xl mx-auto px-4 pb-28">
            <Routes>
              <Route path="/" element={<LibraryScreen />} />
              <Route path="/recos" element={<RecosScreen />} />
              <Route path="/profil" element={<ProfileScreen />} />
              <Route path="/livre/:id" element={<BookScreen />} />
            </Routes>
          </main>
          <TabBar />
        </BrowserRouter>
      </StoreProvider>
    </ErrorBoundary>
  );
}
