using System;
using DBMSLab.Api.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DBMSLab.Api.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261226180000_AddTestLessonLink")]
public partial class AddTestLessonLink : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<Guid>(
            name: "LessonId", table: "tests", type: "uuid", nullable: true);

        migrationBuilder.CreateIndex(
            name: "IX_tests_LessonId", table: "tests", column: "LessonId");

        migrationBuilder.AddForeignKey(
            name: "FK_tests_lessons_LessonId", table: "tests", column: "LessonId",
            principalTable: "lessons", principalColumn: "Id",
            onDelete: ReferentialAction.Restrict);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(name: "FK_tests_lessons_LessonId", table: "tests");
        migrationBuilder.DropIndex(name: "IX_tests_LessonId", table: "tests");
        migrationBuilder.DropColumn(name: "LessonId", table: "tests");
    }
}
