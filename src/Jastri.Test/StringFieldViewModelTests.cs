using System.ComponentModel;
using Jastri.Core;
using Jastri.Desktop.ViewModels;

namespace Jastri.Test;

public class StringFieldViewModelTests
{
    private const string DataJson = """
        { "title": "Hello", "count": 3 }
        """;

    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "title": {
              "type": "string",
              "title": "Site title",
              "description": "Shown in the tab",
              "minLength": 3
            },
            "count": { "type": "integer" }
          },
          "required": [ "title" ]
        }
        """;

    private static StringFieldViewModel TitleField(out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new StringFieldViewModel(document, document.Schema.Children[0], "/title");
    }

    [Fact]
    public void Value_Get_ReadsTheDocument()
    {
        StringFieldViewModel field = TitleField(out Document document);
        Assert.Equal("Hello", field.Value);
    }

    [Fact]
    public void Value_AfterDocumentEdit_ReadsTheNewText()
    {
        // The field caches nothing, so a write behind its back is still visible.
        StringFieldViewModel field = TitleField(out Document document);
        document.Set("/title", "Bye");
        Assert.Equal("Bye", field.Value);
    }

    [Fact]
    public void Value_Set_WritesThroughTheDocument()
    {
        StringFieldViewModel field = TitleField(out Document document);
        field.Value = "Bye";
        Assert.Equal("Bye", field.Value);
        Assert.True(document.CanUndo);
    }

    [Fact]
    public void Value_SetSameText_WritesNothing()
    {
        StringFieldViewModel field = TitleField(out Document document);
        field.Value = "Hello";
        Assert.False(document.CanUndo);
        Assert.False(document.IsDirty);
    }

    [Fact]
    public void Value_NonStringNode_ReadsTheRawText()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        var field = new StringFieldViewModel(document, document.Schema.Children[1], "/count");
        Assert.Equal("3", field.Value);
    }

    [Fact]
    public void Value_MissingPointer_ReadsEmpty()
    {
        Document document = Document.Parse("""{ }""", SchemaJson);
        var field = new StringFieldViewModel(document, document.Schema.Children[0], "/title");
        Assert.Equal("", field.Value);
    }

    [Fact]
    public void RefreshValue_Always_RaisesValueChanged()
    {
        StringFieldViewModel field = TitleField(out Document document);
        List<string?> raised = Recorded(field);
        field.RefreshValue();
        Assert.Contains(nameof(StringFieldViewModel.Value), raised);
    }

    [Fact]
    public void Label_FromSchema_UsesTheTitle()
    {
        StringFieldViewModel field = TitleField(out Document document);
        Assert.Equal("Site title", field.Label);
        Assert.Equal("Shown in the tab", field.Description);
        Assert.True(field.IsRequired);
    }

    [Fact]
    public void RefreshError_ValueBreaksARule_ReportsTheMessage()
    {
        StringFieldViewModel field = TitleField(out Document document);
        field.Value = "ab";
        field.RefreshError();
        Assert.True(field.HasError);
        Assert.Equal("Must be at least 3 characters", field.Error);
    }

    [Fact]
    public void RefreshError_ValueIsGoodAgain_ClearsTheMessage()
    {
        StringFieldViewModel field = TitleField(out Document document);
        field.Value = "ab";
        field.RefreshError();
        field.Value = "Hello";
        field.RefreshError();
        Assert.False(field.HasError);
        Assert.Null(field.Error);
    }

    [Fact]
    public void RefreshError_MessageChanges_RaisesErrorAndHasError()
    {
        StringFieldViewModel field = TitleField(out Document document);
        field.Value = "ab";
        List<string?> raised = Recorded(field);
        field.RefreshError();
        Assert.Contains(nameof(StringFieldViewModel.Error), raised);
        Assert.Contains(nameof(StringFieldViewModel.HasError), raised);
    }

    [Fact]
    public void RefreshError_SameMessageTwice_RaisesOnce()
    {
        StringFieldViewModel field = TitleField(out Document document);
        field.Value = "ab";
        field.RefreshError();
        List<string?> raised = Recorded(field);
        field.RefreshError();
        Assert.Empty(raised);
    }

    private static List<string?> Recorded(INotifyPropertyChanged source)
    {
        List<string?> names = [];
        source.PropertyChanged += (_, arguments) => names.Add(arguments.PropertyName);
        return names;
    }
}
