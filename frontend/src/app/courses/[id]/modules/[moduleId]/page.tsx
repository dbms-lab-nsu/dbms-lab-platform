"use client";

import { useParams } from "next/navigation";
import ContentAccess from "@/components/courses/ContentAccess";
import { SectionNavigation } from "@/components/learning/NavigationWidgets";

export default function ModulePage() {
  const params = useParams<{ id: string; moduleId: string }>();
  return <ContentAccess>
    <SectionNavigation courseId={params.id} moduleId={params.moduleId}/>
  </ContentAccess>;
}
