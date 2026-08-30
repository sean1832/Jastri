using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class ChoiceFieldViewModelTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "theme": { "type": "string", "title": "Theme", "enum": ["light", "dark", "auto"] }
          }
        }
        """;

    private static ChoiceFieldViewModel Field(string dataJson, out Document document)
    {
        document = Document.Parse(dataJson, SchemaJson);
        return new ChoiceFieldViewModel(document, document.Schema.Children[0], "/theme");
    }

    // --- Options ---

    [Fact]
    public void Options_FromSchema_KeepTheSchemaOrder()
    {
        ChoiceFieldViewModel field = Field("""{ "theme": "dark" }""", out Document _);
        Assert.Equal(["light", "dark", "auto"], field.Options);
    }

    // --- Value ---

    [Fact]
    public void Value_Get_ReadsTheDocument()
    {
        ChoiceFieldViewModel field = Field("""{ "theme": "dark" }""", out Document _);
        Assert.Equal("dark", field.Value);
    }

    [Fact]
    public void Value_UnlistedText_ReadsNull()
    {
        ChoiceFieldViewModel field = Field("""{ "theme": "purple" }""", out Document _);
        Assert.Null(field.Value);
    }

    [Fact]
    public void Value_WrongLetterCase_ReadsNull()
    {
        ChoiceFieldViewModel field = Field("""{ "theme": "Dark" }""", out Document _);
        Assert.Null(field.Value);
    }

    [Fact]
    public void Value_NotText_ReadsNull()
    {
        ChoiceFieldViewModel field = Field("""{ "theme": 3 }""", out Document _);
        Assert.Null(field.Value);
    }

    [Fact]
    public void Value_MissingKey_ReadsNull()
    {
        ChoiceFieldViewModel field = Field("""{ }""", out Document _);
        Assert.Null(field.Value);
    }

    [Fact]
    public void Value_Set_WritesThroughTheDocument()
    {
        ChoiceFieldViewModel field = Field("""{ "theme": "dark" }""", out Document document);
        field.Value = "auto";
        Assert.Equal("auto", document.Root["theme"]?.GetValue<string>());
    }

    [Fact]
    public void Value_SetTheSameChoice_WritesNothing()
    {
        ChoiceFieldViewModel field = Field("""{ "theme": "dark" }""", out Document document);
        field.Value = "dark";
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Value_SetNull_WritesNothing()
    {
        // A dropdown clears its selection while its items reload. That must not wipe the data.
        ChoiceFieldViewModel field = Field("""{ "theme": "dark" }""", out Document document);
        field.Value = null;
        Assert.Equal("dark", document.Root["theme"]?.GetValue<string>());
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Value_SetOnAMissingKey_AddsTheKey()
    {
        ChoiceFieldViewModel field = Field("""{ }""", out Document document);
        field.Value = "light";
        Assert.Equal("light", document.Root["theme"]?.GetValue<string>());
    }

    [Fact]
    public void Value_AfterUndo_ReadsTheOldChoice()
    {
        ChoiceFieldViewModel field = Field("""{ "theme": "dark" }""", out Document document);
        field.Value = "auto";
        document.Undo();
        Assert.Equal("dark", field.Value);
    }

    [Fact]
    public void RefreshValue_Always_RaisesValueChanged()
    {
        ChoiceFieldViewModel field = Field("""{ "theme": "dark" }""", out Document _);
        List<string?> names = [];
        field.PropertyChanged += (_, arguments) => names.Add(arguments.PropertyName);
        field.RefreshValue();
        Assert.Equal([nameof(ChoiceFieldViewModel.Value)], names);
    }

    // --- Error ---

    [Fact]
    public void RefreshError_UnlistedText_ReportsTheAllowedValues()
    {
        ChoiceFieldViewModel field = Field("""{ "theme": "purple" }""", out Document _);
        field.RefreshError();
        Assert.Equal("Must be one of: light, dark, auto", field.Error);
    }

    [Fact]
    public void RefreshError_GoodChoice_ReportsNothing()
    {
        ChoiceFieldViewModel field = Field("""{ "theme": "dark" }""", out Document _);
        field.RefreshError();
        Assert.Null(field.Error);
    }

    // --- Through the form ---

    [Fact]
    public void Form_StringWithAnEnum_GetsTheDropdown()
    {
        Document document = Document.Parse("""{ "theme": "dark" }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        Assert.IsType<ChoiceFieldViewModel>(form.Fields[0]);
    }

    [Fact]
    public void Form_StringWithoutAnEnum_GetsTheTextBox()
    {
        Document document = Document.Parse(
            """{ "title": "Hello" }""",
            """{ "type": "object", "properties": { "title": { "type": "string" } } }""");
        using var form = new DocumentViewModel(document);
        Assert.IsType<StringFieldViewModel>(form.Fields[0]);
    }
}
