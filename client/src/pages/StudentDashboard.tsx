import { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { StudentTopNav } from '../components/student/StudentTopNav';
import { StudentSidebar, type StudentTab } from '../components/student/StudentSidebar';
import { StudentOverview } from '../components/student/StudentOverview';
import { useTasksAndSubmissions } from '../hooks/useTasksAndSubmissions';
import { AppFooter } from '../components/layout/AppFooter';
import { LoadingState } from '../components/common/LoadingState';

// Every tab except the landing one loads when it is first opened.
const ProfileSection = lazy(() =>
  import('../components/profile/ProfileSection').then((m) => ({ default: m.ProfileSection })),
);
const GradesSection = lazy(() =>
  import('../components/student/GradesSection').then((m) => ({ default: m.GradesSection })),
);
const TaskListSection = lazy(() =>
  import('../components/student/TaskListSection').then((m) => ({ default: m.TaskListSection })),
);
const VocabExplorer = lazy(() =>
  import('../components/vocab/VocabExplorer').then((m) => ({ default: m.VocabExplorer })),
);
const AssignedQuizzes = lazy(() =>
  import('../components/quiz/AssignedQuizzes').then((m) => ({ default: m.AssignedQuizzes })),
);
const AuthoredLectures = lazy(() =>
  import('../components/student/AuthoredLectures').then((m) => ({ default: m.AuthoredLectures })),
);

const TAB_IDS: StudentTab[] = ['dashboard', 'lectures', 'quizzes', 'activities', 'performance', 'grades', 'profile'];

function tabFromHash(): StudentTab | null {
  const hash = window.location.hash.replace('#', '');
  return (TAB_IDS as string[]).includes(hash) ? (hash as StudentTab) : null;
}

export function StudentDashboard() {
  const { session, logout } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<StudentTab>(tabFromHash() ?? 'dashboard');

  // Notification links like /dashboard/student#grades open the matching tab.
  useEffect(() => {
    const onHash = () => {
      const tab = tabFromHash();
      if (tab) setActiveTab(tab);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  // Only poll while a tab that shows tasks or grades is open.
  const learning = useTasksAndSubmissions(
    session?.token ?? '',
    activeTab === 'dashboard' || activeTab === 'activities' || activeTab === 'performance' || activeTab === 'grades',
  );

  const changeTab = (tab: StudentTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0 });
  };

  const handleSignOut = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col">
      <StudentTopNav
        activeTab={activeTab}
        onChangeTab={changeTab}
        studentName={session?.user.name ?? ''}
        onSignOut={handleSignOut}
      />

      <div className="mx-auto grid w-full grid-cols-[minmax(0,1fr)] max-w-[1400px] 2xl:max-w-[1760px] flex-1 gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10 lg:py-10 xl:px-8">
        <StudentSidebar activeTab={activeTab} onChangeTab={changeTab} />
        <main className="min-w-0">
        {/* The landing tab skips the fade so the first paint (the LCP element) is never held at opacity 0. */}
        <div key={activeTab} className={activeTab === 'dashboard' ? undefined : 'animate-fade-in-up'}>
          <Suspense fallback={<LoadingState />}>
          {activeTab === 'dashboard' && (
            <StudentOverview name={session?.user.name ?? ''} learning={learning} onOpen={changeTab} />
          )}
          {activeTab === 'lectures' && (
            <div className="flex flex-col gap-14">
              <AuthoredLectures />
              <VocabExplorer />
            </div>
          )}
          {activeTab === 'quizzes' && (
            <AssignedQuizzes />
          )}
          {activeTab === 'activities' && (
            <TaskListSection
              type="ACTIVITY"
              title="Activities"
              subtitle="Short tasks tied to what you're currently learning."
              learning={learning}
            />
          )}
          {activeTab === 'performance' && (
            <TaskListSection
              type="PERFORMANCE_TASK"
              title="Performance tasks"
              subtitle="Bigger, multi-step tasks worth more points."
              learning={learning}
            />
          )}
          {activeTab === 'grades' && <GradesSection learning={learning} />}
          {activeTab === 'profile' && <ProfileSection />}
          </Suspense>
        </div>
        </main>
      </div>

      <AppFooter />
    </div>
  );
}
