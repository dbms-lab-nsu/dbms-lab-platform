import type { CourseStructureDto } from "./api";

export interface Lesson {
  id: string;
  courseId: string;
  moduleId: string;
  topicId: string;
  title: string;
  sortOrder: number;
  content: string;
}

export function sortCourse(course: CourseStructureDto): CourseStructureDto {
  return {
    ...course,
    modules: [...course.modules].sort((a, b) => a.sortOrder - b.sortOrder).map((module) => ({
      ...module,
      topics: [...module.topics].sort((a, b) => a.sortOrder - b.sortOrder).map((topic) => ({
        ...topic,
        items: [...topic.items].sort((a, b) => a.sortOrder - b.sortOrder),
      })),
    })),
  };
}

export function contentError(error: unknown): string {
  if (typeof error !== "object" || error === null || !("kind" in error)) {
    return "Не удалось обработать ответ сервера.";
  }
  if (error.kind === "network") return "Не удалось связаться с сервером.";
  if (error.kind === "http" && "status" in error) {
    switch (error.status) {
      case 400: return "Некорректный адрес материала.";
      case 401: return "Для просмотра материала необходимо войти.";
      case 403: return "У вас нет доступа к этому материалу.";
      case 404: return "Материал не найден.";
    }
  }
  return "Не удалось загрузить материал. Попробуйте ещё раз.";
}
