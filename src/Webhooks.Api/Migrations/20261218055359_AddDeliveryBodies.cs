using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Webhooks.Api.Migrations;

/// <inheritdoc />
public partial class _20261218055359_AddDeliveryBodies : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "LastRequestBody",
            table: "Deliveries",
            type: "text",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "LastResponseBody",
            table: "Deliveries",
            type: "text",
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "LastRequestBody",
            table: "Deliveries");

        migrationBuilder.DropColumn(
            name: "LastResponseBody",
            table: "Deliveries");
    }
}
