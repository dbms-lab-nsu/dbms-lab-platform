"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import ContentAccess from "@/components/courses/ContentAccess";
import { SectionNavigation } from "@/components/learning/NavigationWidgets";

function TopicView() {
  const params = useParams<{ id: string; topicId: string }>();
  const query = useSearchParams();
  const moduleId = query.get("moduleId") ?? "";
  // The module ID is a navigation hint. The page never trusts it for authorization;
  // backend validates enrollment and the outline is searched by course ID.
  return <ContentAccess>
    <SectionNavigation courseId={params.id} moduleId={moduleId} topicId={params.topicId}/>
  </ContentAccess>;
}

export default function TopicPage() {
  return <Suspense fallback={<p role="status">Загрузка темы…</p>}><TopicView /></Suspense>;
}
