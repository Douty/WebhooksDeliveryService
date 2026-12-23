using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Webhooks.Api.Migrations;

/// <inheritdoc />
public partial class _20261223170840_AddDeliveryTrace : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<int>(
            name: "LastDurationMs",
            table: "Deliveries",
            type: "integer",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "LastRequestHeaders",
            table: "Deliveries",
            type: "text",
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "LastDurationMs",
            table: "Deliveries");

        migrationBuilder.DropColumn(
            name: "LastRequestHeaders",
            table: "Deliveries");
    }
}
